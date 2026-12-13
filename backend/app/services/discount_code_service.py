"""Discount codes «کد تخفیف» (migration 0099) — behind DISCOUNT_CODES_ENABLED, default OFF.

Rules (conservative defaults; open owner decisions are listed in docs/reports/discount-codes.md):
  * personal shopping mode only — never in «پرسنل سازمان» / «سازمانی و عمده» carts, so an organization price is
    never discounted (personal carts are always priced at the public retail tier);
  * the discount comes off the merchandise subtotal BEFORE VAT, after any 60Coin / recurring discount already
    taken (it is computed on what is left); shipping is never discounted;
  * percent codes: base * bps // 10000 (integer floor), then capped by max_discount_minor;
    fixed codes: amount_minor; both are capped by the remaining merchandise subtotal (never below zero);
  * min_subtotal_minor is checked against that same remaining merchandise subtotal;
  * limits (total and per user) count consumed redemptions plus reservations whose payment intent is still open;
    checkout runs inside BEGIN IMMEDIATE, so two concurrent checkouts cannot both take the last use;
  * codes are never deleted — admin can only disable them.
Nothing monetary comes from the client: the cart only stores which code was applied, the server recomputes.
"""
from __future__ import annotations

import os
import re
import sqlite3
from datetime import datetime, timedelta, timezone

from app.core.db import Database
from app.core.errors import ApiError, ConflictError, NotFoundError, ValidationError
from app.services import audit_service, cart_service, shopping_mode

FLAG_ENV = "DISCOUNT_CODES_ENABLED"
CODE_RE = re.compile(r"^[A-Z0-9][A-Z0-9_-]{2,31}$")
_FA_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
# Per-user brute-force guard on apply: N failed attempts in the window → refuse further attempts for a while.
FAILED_APPLY_LIMIT = 10
FAILED_APPLY_WINDOW_MINUTES = 15
OPEN_INTENT_STATUSES = ("pending", "authorized")


class TooManyAttemptsError(ApiError):
    status_code = 429
    code = "discount_code_rate_limited"


def enabled() -> bool:
    return os.environ.get(FLAG_ENV, "").strip().lower() in ("1", "true", "yes", "on")


def require_enabled() -> None:
    if not enabled():
        raise NotFoundError("کد تخفیف فعال نیست", code="discount_codes_disabled")


def normalize_code(raw) -> str:
    if not isinstance(raw, str):
        raise ValidationError("کد تخفیف باید متن باشد", code="discount_code_invalid")
    code = raw.translate(_FA_DIGITS).strip().upper()
    if not CODE_RE.match(code):
        raise ValidationError("قالب کد تخفیف درست نیست", code="discount_code_invalid")
    return code


def _parse_ts(value) -> datetime | None:
    if value in (None, ""):
        return None
    if not isinstance(value, str):
        raise ValidationError("تاریخ باید متن ISO باشد")
    try:
        dt = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError as exc:
        raise ValidationError("قالب تاریخ درست نیست (ISO 8601)") from exc
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _iso(dt: datetime | None) -> str | None:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ") if dt else None


def _uses(conn: sqlite3.Connection, code_id: int, user_id: int | None = None) -> int:
    sql = ("SELECT COUNT(*) AS n FROM discount_code_redemptions r JOIN payment_intents pi ON pi.id = r.payment_intent_id "
           "WHERE r.discount_code_id = ? AND (r.status = 'consumed' OR pi.status IN (?, ?))")
    args: list = [code_id, *OPEN_INTENT_STATUSES]
    if user_id is not None:
        sql += " AND r.user_id = ?"
        args.append(user_id)
    return int(conn.execute(sql, args).fetchone()["n"])


def evaluate(conn: sqlite3.Connection, code_row, *, user_id: int, base_minor: int, mode: str,
             now: datetime | None = None) -> tuple[int, str | None, str]:
    """(discount_minor, issue_code, issue_message). issue_code None means the code applies."""
    now = now or datetime.now(timezone.utc)
    if mode != shopping_mode.PERSONAL or code_row["scope"] != "personal":
        return 0, "discount_personal_only", "کد تخفیف فقط برای خرید شخصی است"
    if code_row["status"] != "active":
        return 0, "discount_code_inactive", "این کد تخفیف فعال نیست"
    starts, ends = _parse_ts(code_row["starts_at"]), _parse_ts(code_row["ends_at"])
    if starts and now < starts:
        return 0, "discount_code_not_started", "زمان استفاده از این کد هنوز نرسیده است"
    if ends and now >= ends:
        return 0, "discount_code_expired", "مهلت این کد تخفیف تمام شده است"
    if base_minor <= 0:
        return 0, "discount_code_min_subtotal", "مبلغ خرید برای این کد کافی نیست"
    if base_minor < int(code_row["min_subtotal_minor"] or 0):
        return 0, "discount_code_min_subtotal", "مبلغ خرید برای این کد کافی نیست"
    if code_row["max_total_uses"] is not None and _uses(conn, int(code_row["id"])) >= int(code_row["max_total_uses"]):
        return 0, "discount_code_exhausted", "ظرفیت استفاده از این کد تمام شده است"
    if _uses(conn, int(code_row["id"]), user_id) >= int(code_row["max_uses_per_user"]):
        return 0, "discount_code_user_limit", "شما قبلاً از این کد استفاده کرده‌اید"
    if code_row["kind"] == "percent":
        amount = base_minor * int(code_row["percent_bps"]) // 10_000
    else:
        amount = int(code_row["amount_minor"])
    if code_row["max_discount_minor"] is not None:
        amount = min(amount, int(code_row["max_discount_minor"]))
    amount = max(0, min(amount, base_minor))
    if amount <= 0:
        return 0, "discount_code_min_subtotal", "مبلغ خرید برای این کد کافی نیست"
    return amount, None, ""


def for_cart(conn: sqlite3.Connection, *, user_id: int, mode: str, base_minor: int,
             now: datetime | None = None) -> dict | None:
    """The code applied to this user's active cart of ``mode`` and what it is worth now; None if none/flag off."""
    if not enabled():
        return None
    cart_id = cart_service.active_cart_id(conn, user_id, mode)
    if cart_id is None:
        return None
    row = conn.execute(
        "SELECT d.* FROM carts c JOIN discount_codes d ON d.id = c.discount_code_id WHERE c.id = ?", (cart_id,)
    ).fetchone()
    if row is None:
        return None
    amount, issue, message = evaluate(conn, row, user_id=user_id, base_minor=base_minor, mode=mode, now=now)
    return {"id": int(row["id"]), "code": row["code"], "discount_minor": amount,
            "issue": issue, "issue_message": message or None}


# ───────────────────────────────────────────────────────── customer: apply / remove
def _failed_recently(conn: sqlite3.Connection, user_id: int) -> int:
    since = (datetime.now(timezone.utc) - timedelta(minutes=FAILED_APPLY_WINDOW_MINUTES)).strftime("%Y-%m-%d %H:%M:%S")
    row = conn.execute(
        "SELECT COUNT(*) AS n FROM audit_logs WHERE actor_user_id = ? AND action = 'discount_code.apply_failed' "
        "AND datetime(created_at) >= datetime(?)", (user_id, since)).fetchone()
    return int(row["n"])


def apply_to_cart(db: Database, *, user_id: int, raw_code, mode: str, ip_address: str | None = None) -> dict:
    require_enabled()
    mode = shopping_mode.parse(mode)
    with db.read_transaction() as conn:
        if _failed_recently(conn, user_id) >= FAILED_APPLY_LIMIT:
            raise TooManyAttemptsError("تلاش‌های ناموفق زیاد بود؛ چند دقیقه بعد دوباره امتحان کنید")
    try:
        code = normalize_code(raw_code)
        with db.write_transaction() as conn:
            shopping_mode.require(conn, user_id, mode)
            if mode != shopping_mode.PERSONAL:
                raise ValidationError("کد تخفیف فقط برای خرید شخصی است", code="discount_personal_only")
            cart_id = cart_service.active_cart_id(conn, user_id, mode)
            cart = cart_service.read_cart(conn, user_id, 0, mode) if cart_id is not None else None
            if cart is None or not cart["items"]:
                raise ValidationError("سبد خرید خالی است", code="cart_empty")
            row = conn.execute("SELECT * FROM discount_codes WHERE code = ?", (code,)).fetchone()
            if row is None:
                raise NotFoundError("کد تخفیف پیدا نشد", code="discount_code_not_found")
            # Preview against the gross merchandise subtotal; the quote recomputes it after other discounts.
            _, issue, message = evaluate(conn, row, user_id=user_id, base_minor=int(cart["subtotal_minor"]), mode=mode)
            if issue:
                raise ConflictError(message, code=issue)
            conn.execute("UPDATE carts SET discount_code_id = ?, updated_at = datetime('now') WHERE id = ?",
                         (int(row["id"]), cart_id))
            audit_service.record(conn, action="discount_code.applied", entity_type="cart", entity_id=cart_id,
                                 actor_user_id=user_id, metadata={"code_id": int(row["id"])}, ip_address=ip_address)
    except (ValidationError, NotFoundError, ConflictError) as exc:
        if getattr(exc, "code", "") not in ("cart_empty", "discount_personal_only"):
            with db.write_transaction() as conn:
                audit_service.record(conn, action="discount_code.apply_failed", entity_type="cart",
                                     actor_user_id=user_id, metadata={"reason": exc.code}, ip_address=ip_address)
        raise
    return {"code": code, "applied": True}


def remove_from_cart(db: Database, *, user_id: int, mode: str) -> dict:
    require_enabled()
    mode = shopping_mode.parse(mode)
    with db.write_transaction() as conn:
        cart_id = cart_service.active_cart_id(conn, user_id, mode)
        if cart_id is not None:
            conn.execute("UPDATE carts SET discount_code_id = NULL, updated_at = datetime('now') WHERE id = ?",
                         (cart_id,))
    return {"applied": False}


# ───────────────────────────────────────────────────────── checkout hooks
def reserve(conn: sqlite3.Connection, *, intent_id: int, user_id: int, code_id: int, amount_minor: int) -> None:
    conn.execute("UPDATE payment_intents SET discount_code_id = ?, code_discount_minor = ? WHERE id = ?",
                 (code_id, amount_minor, intent_id))
    conn.execute("INSERT INTO discount_code_redemptions (discount_code_id, user_id, payment_intent_id, amount_minor) "
                 "VALUES (?,?,?,?)", (code_id, user_id, intent_id, amount_minor))


def consume(conn: sqlite3.Connection, *, intent_id: int, order_id: int) -> dict | None:
    intent = conn.execute("SELECT discount_code_id, code_discount_minor FROM payment_intents WHERE id = ?",
                          (intent_id,)).fetchone()
    if intent is None or not intent["discount_code_id"] or not int(intent["code_discount_minor"] or 0):
        return None
    conn.execute("UPDATE orders SET discount_code_id = ?, code_discount_minor = ? WHERE id = ?",
                 (int(intent["discount_code_id"]), int(intent["code_discount_minor"]), order_id))
    conn.execute("UPDATE discount_code_redemptions SET status = 'consumed', order_id = ?, "
                 "updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE payment_intent_id = ?", (order_id, intent_id))
    code = conn.execute("SELECT code FROM discount_codes WHERE id = ?", (int(intent["discount_code_id"]),)).fetchone()
    return {"code": code["code"] if code else None, "discount_minor": int(intent["code_discount_minor"])}


# ───────────────────────────────────────────────────────── admin
def _admin_dto(conn: sqlite3.Connection, row) -> dict:
    keys = ("id", "code", "kind", "percent_bps", "amount_minor", "max_discount_minor", "min_subtotal_minor",
            "starts_at", "ends_at", "max_total_uses", "max_uses_per_user", "scope", "status", "description",
            "created_at", "disabled_at")
    dto = {k: row[k] for k in keys}
    dto["uses"] = _uses(conn, int(row["id"]))
    dto["discount_total_minor"] = int(conn.execute(
        "SELECT COALESCE(SUM(amount_minor),0) AS n FROM discount_code_redemptions "
        "WHERE discount_code_id = ? AND status = 'consumed'", (int(row["id"]),)).fetchone()["n"])
    return dto


def _pos_int(body: dict, field: str, *, required: bool = False, allow_zero: bool = False):
    value = body.get(field)
    if value in (None, ""):
        if required:
            raise ValidationError(f"فیلد {field} لازم است", details={field: "لازم"})
        return None
    if isinstance(value, bool) or not isinstance(value, int) or value < (0 if allow_zero else 1):
        raise ValidationError(f"فیلد {field} باید عدد صحیح مثبت باشد", details={field: "عدد صحیح مثبت"})
    return value


def admin_create(db: Database, *, actor_user_id: int, body: dict, ip_address: str | None = None) -> dict:
    code = normalize_code(body.get("code"))
    kind = body.get("kind")
    if kind not in ("percent", "fixed"):
        raise ValidationError("نوع کد باید percent یا fixed باشد", details={"kind": "percent | fixed"})
    percent_bps = _pos_int(body, "percent_bps", required=kind == "percent") if kind == "percent" else None
    if percent_bps is not None and percent_bps > 10_000:
        raise ValidationError("درصد تخفیف نمی‌تواند بیش از ۱۰۰٪ باشد", details={"percent_bps": "≤ 10000"})
    amount_minor = _pos_int(body, "amount_minor", required=True) if kind == "fixed" else None
    max_discount = _pos_int(body, "max_discount_minor")
    if kind == "percent" and max_discount is None:
        # Conservative: an uncapped percentage code is refused; the owner must state a ceiling.
        raise ValidationError("برای کد درصدی سقف تخفیف لازم است", details={"max_discount_minor": "لازم"})
    min_subtotal = _pos_int(body, "min_subtotal_minor", allow_zero=True) or 0
    starts, ends = _parse_ts(body.get("starts_at")), _parse_ts(body.get("ends_at"))
    if ends is None:
        raise ValidationError("تاریخ پایان لازم است", details={"ends_at": "لازم"})
    if starts and ends <= starts:
        raise ValidationError("تاریخ پایان باید بعد از شروع باشد", details={"ends_at": "> starts_at"})
    max_total = _pos_int(body, "max_total_uses")
    per_user = _pos_int(body, "max_uses_per_user") or 1
    description = body.get("description")
    if description is not None and (not isinstance(description, str) or len(description) > 300):
        raise ValidationError("توضیح حداکثر ۳۰۰ نویسه", details={"description": "≤ 300"})
    with db.write_transaction() as conn:
        if conn.execute("SELECT 1 FROM discount_codes WHERE code = ?", (code,)).fetchone():
            raise ConflictError("این کد قبلاً ساخته شده است", code="discount_code_exists")
        cur = conn.execute(
            "INSERT INTO discount_codes (code, kind, percent_bps, amount_minor, max_discount_minor, min_subtotal_minor,"
            " starts_at, ends_at, max_total_uses, max_uses_per_user, description, created_by_user_id)"
            " VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
            (code, kind, percent_bps, amount_minor, max_discount, min_subtotal, _iso(starts), _iso(ends),
             max_total, per_user, description, actor_user_id))
        code_id = int(cur.lastrowid)
        audit_service.record(conn, action="discount_code.created", entity_type="discount_code", entity_id=code_id,
                             actor_user_id=actor_user_id, metadata={"code": code, "kind": kind}, ip_address=ip_address)
        return _admin_dto(conn, conn.execute("SELECT * FROM discount_codes WHERE id = ?", (code_id,)).fetchone())


def admin_disable(db: Database, *, actor_user_id: int, code_id: int, ip_address: str | None = None) -> dict:
    with db.write_transaction() as conn:
        row = conn.execute("SELECT * FROM discount_codes WHERE id = ?", (code_id,)).fetchone()
        if row is None:
            raise NotFoundError("کد تخفیف پیدا نشد")
        if row["status"] != "disabled":
            conn.execute("UPDATE discount_codes SET status = 'disabled', disabled_by_user_id = ?, "
                         "disabled_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), "
                         "updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?", (actor_user_id, code_id))
            audit_service.record(conn, action="discount_code.disabled", entity_type="discount_code",
                                 entity_id=code_id, actor_user_id=actor_user_id, ip_address=ip_address)
        return _admin_dto(conn, conn.execute("SELECT * FROM discount_codes WHERE id = ?", (code_id,)).fetchone())


def admin_list(db: Database, *, page: int = 1, page_size: int = 50) -> dict:
    page, page_size = max(1, page), min(max(1, page_size), 200)
    with db.read_transaction() as conn:
        total = int(conn.execute("SELECT COUNT(*) AS n FROM discount_codes").fetchone()["n"])
        rows = conn.execute("SELECT * FROM discount_codes ORDER BY id DESC LIMIT ? OFFSET ?",
                            (page_size, (page - 1) * page_size)).fetchall()
        return {"items": [_admin_dto(conn, r) for r in rows], "total": total, "page": page,
                "page_size": page_size, "enabled": enabled()}
