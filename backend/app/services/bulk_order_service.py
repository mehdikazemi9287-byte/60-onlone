"""«سفارش عمده و مراسم» — one entry point and one case file (پرونده) for every non-ordinary purchase.

Spec: docs/specs/BULK-ORDER-SCENARIO-2026-12-07-FA.md (stage 1: one door, one queue).

* Every line is classified on the SERVER into one of three price kinds:
    priced  — the real buy box has an eligible offer at its base price for this quantity
    tiered  — the winning price comes from a quantity tier or an organization contract
    inquiry — no eligible offer, a free-text line (not in the catalog yet) or a quantity beyond the cashier cap
  Nothing monetary is accepted from the client. An inquiry line has no price until staff enter one.
* No invented totals: a case total is shown only when EVERY line is priced; otherwise only the sum of the
  priced lines is reported, labelled as partial.
* Organization prices only for a purchasing role of an active organization (cashier_service.buyer_context
  enforces it and answers a non-member exactly like an unknown organization).
* Writes are idempotent per (user, Idempotency-Key); every status or price change is appended to
  bulk_order_events. Nothing is ever deleted.
"""
from __future__ import annotations

import datetime as _dt
import hashlib
import json
import secrets

from app.core.errors import ConflictError, NotFoundError, ValidationError
from app.services import cashier_service

OCCASIONS = {
    "wedding": "عروسی", "walimah": "ولیمه", "birthday": "تولد", "mourning": "ختم و عزاداری",
    "nazri": "نذری", "iftar": "افطاری", "yalda": "یلدا", "nowruz": "نوروز", "staff": "بسته‌ی پرسنل",
    "event": "همایش و مراسم", "other": "سایر",
}
BUYER_KINDS = {"person": "شخصی", "group": "هیئت، مسجد، خیریه یا مجموعه", "organization": "سازمان یا شرکت"}
SUBSTITUTIONS = {"exact": "فقط همین برند", "same_tier": "جایگزین هم‌رده قبول است", "any": "برند مهم نیست"}
STATUSES = {
    "submitted": "ثبت‌شده", "reviewing": "در حال قیمت‌گذاری", "quoted": "قیمت اعلام شد",
    "accepted": "تأیید مشتری", "closed": "بسته‌شده", "cancelled": "لغوشده",
}
PRICE_KINDS = {"priced": "قیمت‌دار", "tiered": "قیمت پلکانی", "inquiry": "استعلامی"}
# Staff transitions. 'accepted' is recorded by staff after the customer confirms (payment comes in stage 3).
STAFF_TRANSITIONS = {
    "submitted": {"reviewing", "quoted", "cancelled"},
    "reviewing": {"quoted", "cancelled"},
    "quoted": {"reviewing", "accepted", "cancelled"},
    "accepted": {"closed"},
    "closed": set(),
    "cancelled": set(),
}
MAX_LINES = 60
MAX_QTY = 1_000_000
DAILY_LIMIT = 20
_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def _now() -> str:
    return _dt.datetime.now(_dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _text(value, name: str, limit: int, *, required: bool = False, minimum: int = 2) -> str | None:
    if value is None or (isinstance(value, str) and not value.strip()):
        if required:
            raise ValidationError(f"{name} را وارد کنید", details={"field": name})
        return None
    if not isinstance(value, str):
        raise ValidationError(f"{name} نامعتبر است", details={"field": name})
    value = " ".join(value.split())
    if not minimum <= len(value) <= limit:
        raise ValidationError(f"{name} باید بین {minimum} تا {limit} نویسه باشد", details={"field": name})
    return value


def _qty(value) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or not 1 <= value <= MAX_QTY:
        raise ValidationError("تعداد هر ردیف باید عددی بین ۱ تا ۱٬۰۰۰٬۰۰۰ باشد")
    return value


def _date(value) -> str | None:
    if value in (None, ""):
        return None
    if not isinstance(value, str):
        raise ValidationError("تاریخ نیاز نامعتبر است")
    try:
        d = _dt.date.fromisoformat(value)
    except ValueError:
        raise ValidationError("تاریخ نیاز نامعتبر است") from None
    today = _dt.datetime.now(_dt.timezone.utc).date()
    if d < today or d > today + _dt.timedelta(days=400):
        raise ValidationError("تاریخ نیاز باید از امروز تا حداکثر یک سال بعد باشد")
    return d.isoformat()


def _clean(conn, data) -> dict:
    """Validated, normalized request (no prices). Raises ValidationError / NotFoundError."""
    if not isinstance(data, dict):
        raise ValidationError("درخواست نامعتبر است")
    buyer_kind = data.get("buyer_kind", "person")
    if buyer_kind not in BUYER_KINDS:
        raise ValidationError("نوع خریدار نامعتبر است")
    occasion = data.get("occasion")
    if occasion not in OCCASIONS:
        raise ValidationError("مناسبت را انتخاب کنید")
    org_id = data.get("organization_id")
    if buyer_kind == "organization":
        if isinstance(org_id, bool) or not isinstance(org_id, int) or org_id < 1:
            raise ValidationError("برای خرید سازمانی، سازمان را انتخاب کنید")
    elif org_id is not None:
        raise ValidationError("سازمان فقط برای خرید سازمانی انتخاب می‌شود")
    group_name = _text(data.get("group_name"), "نام مجموعه", 120, required=buyer_kind == "group")
    rows = data.get("lines")
    if not isinstance(rows, list) or not 1 <= len(rows) <= MAX_LINES:
        raise ValidationError(f"بین ۱ تا {MAX_LINES} ردیف کالا وارد کنید")
    lines, seen = [], set()
    for raw in rows:
        if not isinstance(raw, dict):
            raise ValidationError("ردیف کالا نامعتبر است")
        qty = _qty(raw.get("quantity"))
        subst = raw.get("substitution", "same_tier")
        if subst not in SUBSTITUTIONS:
            raise ValidationError("سیاست جایگزینی نامعتبر است")
        brand = _text(raw.get("brand_preference"), "برند دلخواه", 80)
        unit = _text(raw.get("unit"), "واحد", 30, minimum=1)
        slug = raw.get("slug")
        if slug not in (None, ""):
            if not isinstance(slug, str) or len(slug) > 200:
                raise ValidationError("نشانی کالا نامعتبر است")
            row = conn.execute("SELECT id, slug, title_fa FROM products WHERE slug=? AND is_active=1",
                               (slug,)).fetchone()
            if row is None:
                raise NotFoundError("کالا یافت نشد", details={"slug": slug})
            if row["id"] in seen:
                raise ValidationError("کالای تکراری؛ تعداد را در همان ردیف اصلاح کنید")
            seen.add(row["id"])
            lines.append({"product_id": int(row["id"]), "product_slug": row["slug"], "title_fa": row["title_fa"],
                          "brand_preference": brand, "substitution": subst, "quantity": qty, "unit": unit})
        else:
            title = _text(raw.get("title"), "نام کالا", 160, required=True)
            lines.append({"product_id": None, "product_slug": None, "title_fa": title,
                          "brand_preference": brand, "substitution": subst, "quantity": qty, "unit": unit})
    # Only present when the request came from a booth, so older requests keep their idempotency hash.
    shop = {}
    if data.get("shop") not in (None, ""):
        row = conn.execute("SELECT id FROM suppliers WHERE shop_slug=? AND status='active' AND onboarding_stage='approved'",
                           (str(data["shop"])[:200],)).fetchone()
        if row is None:
            raise NotFoundError("غرفه یافت نشد")
        shop = {"shop_supplier_id": int(row["id"])}
    return {
        **shop,
        "buyer_kind": buyer_kind, "organization_id": org_id if buyer_kind == "organization" else None,
        "group_name": group_name, "occasion": occasion, "need_date": _date(data.get("need_date")),
        "city": _text(data.get("city"), "شهر", 60), "note": _text(data.get("note"), "توضیحات", 2000),
        "lines": lines,
    }


def _context(conn, user_id: int, organization_id: int | None) -> dict:
    # buyer_context answers a non-purchasing member exactly like an unknown organization (no membership leak).
    return cashier_service.buyer_context(conn, user_id=user_id, organization_id=organization_id, use_credit=False)


_UNPRICED = {"price_kind": "inquiry", "price_source": None, "offer_id": None,
             "unit_price_minor": None, "line_total_minor": None, "lead_time_days": None}


def _price(conn, ctx: dict, line: dict) -> dict:
    """Attach the server-side price classification to one line (read-only)."""
    out = {**line, **_UNPRICED}
    if line["product_id"] is None or line["quantity"] > cashier_service.MAX_QTY:
        return out
    box = cashier_service.buy_box(conn, line["product_id"], ctx, quantity=line["quantity"])
    win = box.get("winner")
    if not win or win.get("landed_line_minor") is None:
        return out
    out.update({
        "price_kind": "tiered" if win.get("price_source") in ("tier", "contract") else "priced",
        "price_source": "buy_box", "offer_id": win["offer_id"],
        "unit_price_minor": int(win["landed_unit_minor"]), "line_total_minor": int(win["landed_line_minor"]),
        "lead_time_days": win.get("lead_time_days"),
    })
    return out


def _summary(lines: list[dict]) -> dict:
    priced = [l for l in lines if l["unit_price_minor"] is not None]
    all_priced = len(priced) == len(lines)
    lead = [l["lead_time_days"] for l in priced if l.get("lead_time_days") is not None]
    return {
        "line_count": len(lines), "priced_count": len(priced), "inquiry_count": len(lines) - len(priced),
        "all_priced": all_priced,
        "priced_subtotal_minor": sum(l["line_total_minor"] for l in priced),
        # A total exists only when nothing is awaiting inquiry; never an estimate.
        "total_minor": sum(l["line_total_minor"] for l in priced) if all_priced else None,
        "max_lead_time_days": max(lead) if lead else None,
        "excludes": "مالیات بر ارزش افزوده و هزینه‌ی ارسال جداگانه در پیش‌فاکتور محاسبه می‌شود.",
    }


def _decorate(line: dict) -> dict:
    return {**line, "price_kind_fa": PRICE_KINDS[line["price_kind"]],
            "substitution_fa": SUBSTITUTIONS[line["substitution"]]}


# Owner decision 2026-12-20 (spec 2026-12-25, section 7, question 1): outside an organization no price is shown until staff
# announce it. The snapshot is still stored for staff; only the customer's answer is blanked.
_ANNOUNCED = ("quoted", "accepted", "closed")


def _withheld(buyer_kind: str, status: str | None = None) -> bool:
    return buyer_kind != "organization" and status not in _ANNOUNCED


def _blank(lines: list[dict]) -> list[dict]:
    return [{**l, **{k: v for k, v in _UNPRICED.items() if k in l}} for l in lines]


def preview(conn, *, user_id: int, data) -> dict:
    clean = _clean(conn, data)
    ctx = _context(conn, user_id, clean["organization_id"])
    lines = [_price(conn, ctx, l) for l in clean["lines"]]
    if _withheld(clean["buyer_kind"]):
        lines = _blank(lines)
    lines = [_decorate(l) for l in lines]
    return {"lines": lines, "summary": _summary(lines)}


def _code(conn) -> str:
    for _ in range(20):
        code = "BK-" + "".join(secrets.choice(_ALPHABET) for _ in range(8))
        if conn.execute("SELECT 1 FROM bulk_orders WHERE tracking_code=?", (code,)).fetchone() is None:
            return code
    raise ConflictError("ساخت شماره‌ی پیگیری ممکن نشد؛ دوباره تلاش کنید")


def _event(conn, order_id: int, actor: int, kind: str, frm, to, message, now: str) -> None:
    conn.execute("INSERT INTO bulk_order_events(bulk_order_id,actor_user_id,event_type,from_status,to_status,"
                 "message,created_at) VALUES (?,?,?,?,?,?,?)", (order_id, actor, kind, frm, to, message, now))


def _tell_shop(conn, supplier_id: int, line_count: int) -> None:
    """The booth learns that a request came, never who the buyer is; 60Online staff follow the case."""
    from app.services.commerce_ops_service import notify
    for r in conn.execute("SELECT user_id FROM supplier_users WHERE supplier_id=? AND status='active' AND role='owner' "
                          "UNION SELECT user_id FROM suppliers WHERE id=? AND user_id IS NOT NULL", (supplier_id, supplier_id)).fetchall():
        notify(conn, r["user_id"], "shop_bulk_request", "یک درخواست خرید عمده از غرفهٔ شما ثبت شد",
               f"{line_count} ردیف کالا؛ کارشناس ۶۰آنلاین پیگیری می‌کند و در صورت نیاز با شما هماهنگ می‌شود.", "/supplier/shop")


def _shop(conn, supplier_id) -> dict | None:
    r = conn.execute("SELECT shop_slug AS slug, COALESCE(shop_title, display_name) AS title FROM suppliers WHERE id=?",
                     (supplier_id,)).fetchone() if supplier_id else None
    return dict(r) if r else None


def create(conn, *, user_id: int, data, idempotency_key, org_inquiry: bool = False) -> tuple[dict, bool]:
    """``org_inquiry``: opened from /org by a caller whose access buying_levels has already checked. Every line stays
    «استعلامی» for staff to price; the retail buy box is never consulted."""
    if not isinstance(idempotency_key, str) or not 8 <= len(idempotency_key) <= 128:
        raise ValidationError("شناسه‌ی درخواست نامعتبر است")
    clean = _clean(conn, data)
    digest = hashlib.sha256(json.dumps(clean, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    old = conn.execute("SELECT * FROM bulk_orders WHERE user_id=? AND idempotency_key=?",
                       (user_id, idempotency_key)).fetchone()
    if old is not None:
        if old["payload_hash"] != digest:
            raise ConflictError("این شناسه قبلاً برای درخواست دیگری استفاده شده است", code="idempotency_conflict")
        return detail(conn, tracking_code=old["tracking_code"], user_id=user_id), False
    since = (_dt.datetime.now(_dt.timezone.utc) - _dt.timedelta(days=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
    if conn.execute("SELECT COUNT(*) FROM bulk_orders WHERE user_id=? AND created_at>?",
                    (user_id, since)).fetchone()[0] >= DAILY_LIMIT:
        raise ConflictError("تعداد درخواست‌های امروز به سقف رسیده است؛ فردا دوباره تلاش کنید", code="rate_limited")
    if org_inquiry:
        lines = [{**l, **_UNPRICED} for l in clean["lines"]]
    else:
        ctx = _context(conn, user_id, clean["organization_id"])
        lines = [_price(conn, ctx, l) for l in clean["lines"]]
    now, code = _now(), _code(conn)
    cur = conn.execute(
        "INSERT INTO bulk_orders(tracking_code,user_id,organization_id,buyer_kind,group_name,occasion,need_date,city,"
        "note,status,idempotency_key,payload_hash,created_at,updated_at,shop_supplier_id) "
        "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (code, user_id, clean["organization_id"], clean["buyer_kind"], clean["group_name"], clean["occasion"],
         clean["need_date"], clean["city"], clean["note"], "submitted", idempotency_key, digest, now, now,
         clean.get("shop_supplier_id")))
    oid = cur.lastrowid
    for n, l in enumerate(lines, 1):
        conn.execute(
            "INSERT INTO bulk_order_lines(bulk_order_id,line_no,product_id,product_slug,title_fa,brand_preference,"
            "substitution,quantity,unit,price_kind,price_source,offer_id,unit_price_minor,line_total_minor,"
            "lead_time_days) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (oid, n, l["product_id"], l["product_slug"], l["title_fa"], l["brand_preference"], l["substitution"],
             l["quantity"], l["unit"], l["price_kind"], l["price_source"], l["offer_id"], l["unit_price_minor"],
             l["line_total_minor"], l["lead_time_days"]))
    _event(conn, oid, user_id, "created", None, "submitted", "درخواست ثبت شد", now)
    if clean.get("shop_supplier_id"):
        _tell_shop(conn, clean["shop_supplier_id"], len(lines))
    return detail(conn, tracking_code=code, user_id=user_id), True


def _order_view(conn, row, *, staff: bool = False) -> dict:
    lines = [_decorate(dict(l)) for l in conn.execute(
        "SELECT line_no,product_id,product_slug,title_fa,brand_preference,substitution,quantity,unit,price_kind,"
        "price_source,unit_price_minor,line_total_minor,lead_time_days FROM bulk_order_lines "
        "WHERE bulk_order_id=? ORDER BY line_no", (row["id"],))]
    events = [dict(e) for e in conn.execute(
        "SELECT event_type,from_status,to_status,message,created_at FROM bulk_order_events "
        "WHERE bulk_order_id=? ORDER BY id", (row["id"],))]
    withheld = not staff and _withheld(row["buyer_kind"], row["status"])
    if withheld:
        lines = [_decorate(l) for l in _blank(lines)]
        events = [e for e in events if e["event_type"] != "line_priced"]
    out = {k: row[k] for k in ("tracking_code", "buyer_kind", "group_name", "occasion", "need_date", "city", "note",
                               "status", "staff_message", "organization_id", "created_at", "updated_at")}
    out.update({"buyer_kind_fa": BUYER_KINDS[row["buyer_kind"]], "occasion_fa": OCCASIONS.get(row["occasion"]),
                "shop": _shop(conn, row["shop_supplier_id"]),
                "prices_withheld": withheld,
                "status_fa": STATUSES[row["status"]], "lines": lines, "summary": _summary(lines), "events": events})
    if staff:
        u = conn.execute("SELECT phone, full_name FROM users WHERE id=?", (row["user_id"],)).fetchone()
        out["id"] = row["id"]
        out["customer"] = {"user_id": row["user_id"], "phone": u["phone"] if u else None,
                           "full_name": u["full_name"] if u else None}
    return out


def detail(conn, *, tracking_code: str, user_id: int | None = None, staff: bool = False) -> dict:
    if not isinstance(tracking_code, str) or len(tracking_code) > 20:
        raise NotFoundError("پرونده یافت نشد")
    row = conn.execute("SELECT * FROM bulk_orders WHERE tracking_code=?", (tracking_code.upper(),)).fetchone()
    # Not the owner → the same answer as a missing case (no enumeration).
    if row is None or (not staff and row["user_id"] != user_id):
        raise NotFoundError("پرونده یافت نشد")
    return _order_view(conn, row, staff=staff)


def list_mine(conn, *, user_id: int) -> list[dict]:
    rows = conn.execute("SELECT * FROM bulk_orders WHERE user_id=? ORDER BY id DESC LIMIT 100", (user_id,))
    # buyer_kind / organization_id (additive, 2026-12-08): the org panel lists the caller's own cases per organization.
    return [{k: r[k] for k in ("tracking_code", "occasion", "status", "need_date", "created_at", "buyer_kind",
                                "organization_id")}
            | {"occasion_fa": OCCASIONS.get(r["occasion"]), "status_fa": STATUSES[r["status"]]} for r in rows]


def staff_update(conn, *, tracking_code: str, actor: int, data) -> dict:
    """Staff: enter prices for inquiry lines and/or move the status. Every change is an event."""
    if not isinstance(data, dict):
        raise ValidationError("درخواست نامعتبر است")
    row = conn.execute("SELECT * FROM bulk_orders WHERE tracking_code=?",
                       (str(tracking_code).upper(),)).fetchone()
    if row is None:
        raise NotFoundError("پرونده یافت نشد")
    if row["status"] in ("closed", "cancelled"):
        raise ConflictError("این پرونده بسته شده است", code="bulk_order_closed")
    now = _now()
    message = _text(data.get("message"), "پیام به مشتری", 2000)
    prices = data.get("prices") or []
    if not isinstance(prices, list) or len(prices) > MAX_LINES:
        raise ValidationError("فهرست قیمت‌ها نامعتبر است")
    for p in prices:
        if not isinstance(p, dict):
            raise ValidationError("قیمت ردیف نامعتبر است")
        n, unit_price = p.get("line_no"), p.get("unit_price_minor")
        if isinstance(unit_price, bool) or not isinstance(unit_price, int) or not 0 < unit_price <= 10**13:
            raise ValidationError("قیمت واحد باید عدد صحیح مثبت باشد")
        line = conn.execute("SELECT * FROM bulk_order_lines WHERE bulk_order_id=? AND line_no=?",
                            (row["id"], n)).fetchone()
        if line is None:
            raise NotFoundError("ردیف یافت نشد", details={"line_no": n})
        if line["price_source"] == "buy_box":
            raise ConflictError("قیمت این ردیف از پیشنهاد تأییدشده‌ی فروشنده است و دستی عوض نمی‌شود",
                                code="price_from_buy_box")
        conn.execute("UPDATE bulk_order_lines SET unit_price_minor=?, line_total_minor=?, price_source='staff' "
                     "WHERE id=?", (unit_price, unit_price * int(line["quantity"]), line["id"]))
        _event(conn, row["id"], actor, "line_priced", row["status"], row["status"],
               f"ردیف {n}: قیمت واحد {unit_price}", now)
    status = data.get("status")
    if status is not None and status != row["status"]:
        if status not in STAFF_TRANSITIONS[row["status"]]:
            raise ConflictError("این تغییر وضعیت مجاز نیست", code="bulk_order_bad_transition")
        if status == "quoted":
            missing = conn.execute("SELECT COUNT(*) FROM bulk_order_lines WHERE bulk_order_id=? AND "
                                   "unit_price_minor IS NULL", (row["id"],)).fetchone()[0]
            if missing:
                raise ConflictError("تا وقتی ردیفی بی‌قیمت است، اعلام قیمت ممکن نیست", code="bulk_order_unpriced")
        conn.execute("UPDATE bulk_orders SET status=?, updated_at=? WHERE id=?", (status, now, row["id"]))
        _event(conn, row["id"], actor, "status", row["status"], status, message, now)
    if message is not None:
        conn.execute("UPDATE bulk_orders SET staff_message=?, updated_at=? WHERE id=?", (message, now, row["id"]))
        if status is None or status == row["status"]:
            _event(conn, row["id"], actor, "message", row["status"], row["status"], message, now)
    return detail(conn, tracking_code=row["tracking_code"], staff=True)


def queue(conn, *, status: str | None = None) -> list[dict]:
    """Unified staff queue: new bulk cases plus the older request doors that are still open, normalized.
    Old doors are shown read-only with a link to their own page; nothing is moved or rewritten."""
    out = []
    q = "SELECT * FROM bulk_orders" + (" WHERE status=?" if status else " WHERE status NOT IN ('closed','cancelled')")
    for r in conn.execute(q + " ORDER BY id DESC LIMIT 200", (status,) if status else ()):
        n = conn.execute("SELECT COUNT(*), SUM(CASE WHEN unit_price_minor IS NULL THEN 1 ELSE 0 END) FROM bulk_order_lines WHERE bulk_order_id=?",
                         (r["id"],)).fetchone()
        shop = _shop(conn, r["shop_supplier_id"])
        out.append({"source": "bulk", "source_fa": "سفارش عمده", "ref": r["tracking_code"],
                    "title": OCCASIONS.get(r["occasion"], r["occasion"]) + (f" — {r['group_name']}" if r["group_name"] else "")
                    + (f" — غرفهٔ {shop['title']}" if shop else ""),
                    "status": r["status"], "status_fa": STATUSES[r["status"]], "lines": n[0], "unpriced": n[1] or 0,
                    "need_date": r["need_date"], "created_at": r["created_at"],
                    "href": f"/admin/bulk/{r['tracking_code']}"})
    if status:
        return out
    for r in conn.execute("SELECT id, subject, status, created_at FROM customer_requests "
                          "WHERE status IN ('open','reviewing') ORDER BY id DESC LIMIT 100"):
        out.append({"source": "request", "source_fa": "استعلام قدیمی", "ref": str(r["id"]), "title": r["subject"],
                    "status": r["status"], "status_fa": {"open": "ثبت‌شده", "reviewing": "در حال بررسی"}[r["status"]],
                    "created_at": r["created_at"], "href": "/admin/inquiries"})
    for r in conn.execute("SELECT id, organization_name, occasion, status, created_at FROM pack_catalog_requests "
                          "WHERE status='new' ORDER BY id DESC LIMIT 100"):
        out.append({"source": "pack_catalog", "source_fa": "درخواست کاتالوگ پک آماده", "ref": str(r["id"]),
                    "title": f"{r['organization_name']} — {r['occasion']}", "status": r["status"],
                    "status_fa": "جدید", "created_at": r["created_at"], "href": "/admin/packs/catalogs"})
    for r in conn.execute("SELECT id, legal_name, status, created_at FROM b2b_applications WHERE status='new' "
                          "ORDER BY id DESC LIMIT 100"):
        out.append({"source": "b2b", "source_fa": "درخواست حساب تجاری", "ref": str(r["id"]), "title": r["legal_name"],
                    "status": r["status"], "status_fa": "جدید", "created_at": r["created_at"], "href": "/admin/b2b"})
    out.sort(key=lambda x: x["created_at"] or "", reverse=True)
    return out


def meta() -> dict:
    def opts(d):
        return [{"code": k, "label_fa": v} for k, v in d.items()]
    return {"occasions": opts(OCCASIONS), "buyer_kinds": opts(BUYER_KINDS), "substitutions": opts(SUBSTITUTIONS),
            "statuses": opts(STATUSES), "price_kinds": opts(PRICE_KINDS), "max_lines": MAX_LINES}
