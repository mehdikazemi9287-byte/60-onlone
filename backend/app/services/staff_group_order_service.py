"""Staff group orders with colleagues (سفارش گروهی همکاران — Stitch 85, migration 0089).

Rules (owner decisions D-2026-11-29-2 / D-2026-11-30-1):
* A group order lives inside ONE organization. Only ACTIVE members of that ACTIVE organization (any staff role,
  including ``employee``) can create, join (invite code) or read it. Anyone else gets the same 404 as for a
  code that does not exist (no enumeration, no cross-tenant leak).
* Each member keeps an own share: packs allowed by the organization's OPEN benefit programs (fixed pack / pack
  choice); when the organization runs an open credit program, every published pack is allowed (the credit
  allocation's category rules are enforced again at checkout). Only published + visible packs are ever shown.
* Prices shown are the same public pack prices the staff benefits page already shows (pack_service summary);
  never an organization contract price, cost or supplier share.
* The organiser locks the merged basket. After that each member moves HIS OWN share into HIS OWN «پرسنل سازمان»
  cart and pays through the normal staff checkout (own welfare wallet / own credit allocation). This module never
  holds, splits or moves money.
* Rows are never deleted: removing a pack sets its quantity to 0; a cancelled group keeps its rows.
"""
from __future__ import annotations

import json
import secrets
from datetime import datetime, timezone

from app.core.errors import ConflictError, NotFoundError, PermissionError_, ValidationError
from app.services import audit_service, group_discount_service, pack_service, shopping_mode

STAFF_ROLES = ("employee",) + shopping_mode.MANAGER_ROLES
CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
CODE_LEN = 10
MAX_PACK_QTY = 50
_FA_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
_NOT_FOUND = "سفارش گروهی یافت نشد یا برای سازمان شما نیست"


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def _membership(conn, org_id: int, user_id: int):
    marks = ",".join("?" * len(STAFF_ROLES))
    return conn.execute(
        f"""SELECT m.* FROM organization_memberships m JOIN organizations o ON o.id = m.organization_id AND o.status = 'active'
            WHERE m.organization_id = ? AND m.user_id = ? AND m.status = 'active' AND m.role IN ({marks})
            ORDER BY m.id LIMIT 1""", (org_id, user_id, *STAFF_ROLES)).fetchone()


def _int(value, name: str, lo: int, hi: int) -> int:
    if isinstance(value, str) and value.strip().translate(_FA_DIGITS).isdigit():
        value = int(value.strip().translate(_FA_DIGITS))
    if isinstance(value, bool) or not isinstance(value, int) or not lo <= value <= hi:
        raise ValidationError(f"مقدار {name} نامعتبر است")
    return value


def _expired(g) -> bool:
    return bool(g["closes_at"]) and str(g["closes_at"]) < _now()


def normalize_code(raw) -> str:
    code = "".join(ch for ch in str(raw or "").translate(_FA_DIGITS).upper() if ch.isalnum())
    if not 6 <= len(code) <= 16:
        raise NotFoundError(_NOT_FOUND)
    return code


# ── allowed packs ──

def allowed_pack_ids(conn, org_id: int) -> list[int]:
    """Published + visible packs the organization's OPEN benefit programs allow, in catalog order."""
    rows = conn.execute("SELECT mode, pack_ids_json FROM benefit_programs WHERE organization_id = ? AND status = 'open'",
                        (org_id,)).fetchall()
    published = [p["id"] for p in pack_service._published(conn)]
    if any(r["mode"] == "credit" for r in rows):
        return published
    ids: set[int] = set()
    for r in rows:
        ids.update(int(x) for x in json.loads(r["pack_ids_json"] or "[]"))
    return [pid for pid in published if pid in ids]


class _PackCache:
    def __init__(self, conn):
        self.conn, self.data = conn, {}

    def get(self, pack_id: int) -> dict | None:
        if pack_id not in self.data:
            row = self.conn.execute("SELECT * FROM packs WHERE id = ?", (pack_id,)).fetchone()
            self.data[pack_id] = pack_service._summary(self.conn, row, pack_service._items(self.conn, pack_id)) if row else None
        return self.data[pack_id]


def _pack_public(s: dict) -> dict:
    keys = ("id", "slug", "title_fa", "kind_fa", "tier_fa", "occasion", "purpose_fa", "item_count", "unit_count", "image_url",
            "availability", "price_minor", "min_order_qty")
    return {k: s.get(k) for k in keys}


# ── reads ──

def _group_for_member(conn, group_id: int, user_id: int):
    g = conn.execute("SELECT * FROM staff_group_orders WHERE id = ?", (group_id,)).fetchone()
    if not g:
        raise NotFoundError(_NOT_FOUND)
    me = conn.execute("SELECT * FROM staff_group_order_members WHERE group_order_id = ? AND user_id = ?",
                      (group_id, user_id)).fetchone()
    if not me or not _membership(conn, g["organization_id"], user_id):
        raise NotFoundError(_NOT_FOUND)  # ex-members and other tenants see nothing
    return g, me


def _view(conn, g, user_id: int) -> dict:
    cache = _PackCache(conn)
    org = conn.execute("SELECT id, display_name FROM organizations WHERE id = ?", (g["organization_id"],)).fetchone()
    members = conn.execute(
        """SELECT gm.*, u.full_name FROM staff_group_order_members gm JOIN users u ON u.id = gm.user_id
           WHERE gm.group_order_id = ? ORDER BY gm.is_organizer DESC, gm.id""", (g["id"],)).fetchall()
    items = conn.execute("SELECT * FROM staff_group_order_items WHERE group_order_id = ? AND quantity > 0 ORDER BY id",
                         (g["id"],)).fetchall()
    by_member: dict[int, list] = {}
    merged: dict[int, int] = {}
    for it in items:
        by_member.setdefault(it["member_id"], []).append(it)
        merged[it["pack_id"]] = merged.get(it["pack_id"], 0) + int(it["quantity"])

    def lines(rows):
        out, total, priced = [], 0, True
        for it in rows:
            s = cache.get(it["pack_id"])
            if s is None:
                continue
            price = s.get("price_minor")
            line = price * int(it["quantity"]) if price else None
            priced = priced and line is not None
            total += line or 0
            out.append(_pack_public(s) | {"quantity": int(it["quantity"]), "line_total_minor": line})
        return out, (total if priced and out else None)

    member_views, me = [], None
    for m in members:
        ls, total = lines(by_member.get(m["id"], []))
        v = {"id": m["id"], "display_name": (m["full_name"] or "همکار").strip() or "همکار", "is_me": m["user_id"] == user_id,
             "is_organizer": bool(m["is_organizer"]), "share_status": m["share_status"], "items": ls,
             "units": sum(x["quantity"] for x in ls), "total_minor": total}
        member_views.append(v)
        if v["is_me"]:
            me = v
    merged_lines, merged_total = lines([{"pack_id": k, "quantity": q} for k, q in merged.items()])
    is_org = bool(me and me["is_organizer"])
    status = g["status"]
    view = {
        "id": g["id"], "title": g["title"], "note": g["note"], "status": status, "closes_at": g["closes_at"],
        "locked_at": g["locked_at"], "created_at": g["created_at"], "expired": _expired(g) and status == "open",
        "invite_code": g["invite_code"] if status == "open" else None,
        "organization": {"id": org["id"], "display_name": org["display_name"]} if org else None,
        "is_organizer": is_org, "members": member_views, "me": me,
        "merged": {"items": merged_lines, "units": sum(merged.values()), "total_minor": merged_total,
                   "member_count": len(member_views)},
        "allowed_packs": [_pack_public(s) for pid in allowed_pack_ids(conn, g["organization_id"])
                          if (s := cache.get(pid))] if status == "open" else [],
    }
    view["discount"] = group_discount_service.group_view(conn, g["id"], status, sum(merged.values()))
    return view


def list_mine(conn, *, user_id: int) -> dict:
    rows = conn.execute(
        """SELECT g.*, gm.is_organizer, gm.share_status,
                  (SELECT COUNT(*) FROM staff_group_order_members x WHERE x.group_order_id = g.id) AS member_count,
                  (SELECT COALESCE(SUM(quantity), 0) FROM staff_group_order_items i WHERE i.group_order_id = g.id) AS units,
                  o.display_name AS organization_name
           FROM staff_group_orders g JOIN staff_group_order_members gm ON gm.group_order_id = g.id AND gm.user_id = ?
           JOIN organizations o ON o.id = g.organization_id
           ORDER BY g.id DESC LIMIT 50""", (user_id,)).fetchall()
    items = [{"id": r["id"], "title": r["title"], "status": r["status"], "closes_at": r["closes_at"],
              "organization_name": r["organization_name"], "is_organizer": bool(r["is_organizer"]),
              "share_status": r["share_status"], "member_count": int(r["member_count"]), "units": int(r["units"])}
             for r in rows if _membership(conn, r["organization_id"], user_id)]
    access = shopping_mode.access(conn, user_id, shopping_mode.STAFF)
    org_id = access["organization_id"]
    return {"items": items, "can_create": bool(org_id) and bool(allowed_pack_ids(conn, org_id)) if org_id else False,
            "staff_allowed": access["allowed"], "reason": access["reason"]}


def detail(conn, *, user_id: int, group_id: int) -> dict:
    g, _ = _group_for_member(conn, group_id, user_id)
    return _view(conn, g, user_id)


# ── writes ──

def create(conn, *, user_id: int, data: dict, ip_address: str | None = None) -> dict:
    org_id = data.get("organization_id")
    if org_id is None:
        org_id = shopping_mode.access(conn, user_id, shopping_mode.STAFF)["organization_id"]
    else:
        org_id = _int(org_id, "سازمان", 1, 2_147_483_647)
    m = _membership(conn, org_id, user_id) if org_id else None
    if not m:
        raise PermissionError_("سفارش گروهی فقط برای عضو فعال یک سازمان طرف قرارداد است", code="shopping_mode_not_allowed")
    title = data.get("title")
    if not isinstance(title, str) or not 3 <= len(title.strip()) <= 120:
        raise ValidationError("عنوان سفارش گروهی باید ۳ تا ۱۲۰ نویسه باشد")
    note = data.get("note")
    if note is not None and (not isinstance(note, str) or len(note) > 500):
        raise ValidationError("توضیح حداکثر ۵۰۰ نویسه است")
    closes_at = data.get("closes_at")
    if closes_at is not None:
        try:
            parsed = datetime.fromisoformat(str(closes_at).translate(_FA_DIGITS).replace("Z", "+00:00"))
        except ValueError:
            raise ValidationError("مهلت نامعتبر است") from None
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        closes_at = parsed.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
        if closes_at <= _now():
            raise ValidationError("مهلت باید در آینده باشد")
    if not allowed_pack_ids(conn, org_id):
        raise ConflictError("سازمان شما فعلاً برنامهٔ مزایای باز با پک آماده‌ی مجاز ندارد", code="no_allowed_packs")
    for _ in range(5):
        code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LEN))
        if not conn.execute("SELECT 1 FROM staff_group_orders WHERE invite_code = ?", (code,)).fetchone():
            break
    gid = conn.execute("""INSERT INTO staff_group_orders (organization_id, organizer_user_id, title, note, invite_code, closes_at)
                          VALUES (?,?,?,?,?,?)""", (org_id, user_id, title.strip(), (note or "").strip() or None, code, closes_at)).lastrowid
    conn.execute("""INSERT INTO staff_group_order_members (group_order_id, user_id, membership_id, is_organizer)
                    VALUES (?,?,?,1)""", (gid, user_id, m["id"]))
    audit_service.record(conn, action="staff_group_order.created", entity_type="staff_group_order", entity_id=gid,
                         actor_user_id=user_id, metadata={"organization_id": org_id}, ip_address=ip_address)
    return detail(conn, user_id=user_id, group_id=gid)


def join(conn, *, user_id: int, code, ip_address: str | None = None) -> dict:
    g = conn.execute("SELECT * FROM staff_group_orders WHERE invite_code = ?", (normalize_code(code),)).fetchone()
    m = _membership(conn, g["organization_id"], user_id) if g else None
    if not g or not m:
        raise NotFoundError(_NOT_FOUND)  # same answer for "no such code" and "another organization"
    existing = conn.execute("SELECT 1 FROM staff_group_order_members WHERE group_order_id = ? AND user_id = ?",
                            (g["id"], user_id)).fetchone()
    if not existing:
        if g["status"] != "open" or _expired(g):
            raise ConflictError("این سفارش گروهی دیگر عضو تازه نمی‌پذیرد", code="group_closed")
        conn.execute("INSERT INTO staff_group_order_members (group_order_id, user_id, membership_id) VALUES (?,?,?)",
                     (g["id"], user_id, m["id"]))
        audit_service.record(conn, action="staff_group_order.joined", entity_type="staff_group_order", entity_id=g["id"],
                             actor_user_id=user_id, ip_address=ip_address)
    return detail(conn, user_id=user_id, group_id=g["id"])


def set_item(conn, *, user_id: int, group_id: int, pack_slug, quantity) -> dict:
    g, me = _group_for_member(conn, group_id, user_id)
    if g["status"] != "open":
        raise ConflictError("سبد این سفارش گروهی قفل شده است", code="group_locked")
    if _expired(g):
        raise ConflictError("مهلت این سفارش گروهی تمام شده است", code="group_expired")
    qty = _int(quantity, "تعداد", 0, MAX_PACK_QTY)
    if not isinstance(pack_slug, str) or not pack_slug.strip():
        raise ValidationError("پک آماده را انتخاب کنید")
    pack = conn.execute("SELECT id FROM packs WHERE slug = ?", (pack_slug.strip(),)).fetchone()
    if not pack or pack["id"] not in allowed_pack_ids(conn, g["organization_id"]):
        raise ValidationError("این پک آماده در مزایای سازمان شما مجاز نیست", code="pack_not_allowed")
    # Re-check "still open" in the same statement that touches the group row: on PostgreSQL (READ COMMITTED) a
    # concurrent lock/cancel committed after our read makes this match 0 rows instead of editing a locked basket.
    if conn.execute("UPDATE staff_group_orders SET updated_at = ? WHERE id = ? AND status = 'open'",
                    (_now(), g["id"])).rowcount != 1:
        raise ConflictError("سبد این سفارش گروهی قفل شده است", code="group_locked")
    conn.execute("""INSERT INTO staff_group_order_items (group_order_id, member_id, pack_id, quantity) VALUES (?,?,?,?)
                    ON CONFLICT (member_id, pack_id) DO UPDATE SET quantity = excluded.quantity, updated_at = ?""",
                 (g["id"], me["id"], pack["id"], qty, _now()))
    return _view(conn, g, user_id)


def _organizer(conn, group_id: int, user_id: int):
    g, me = _group_for_member(conn, group_id, user_id)
    if not me["is_organizer"]:
        raise PermissionError_("فقط سرگروه می‌تواند این کار را انجام دهد")
    return g


def lock(conn, *, user_id: int, group_id: int, ip_address: str | None = None) -> dict:
    from app.services.commerce_ops_service import notify
    g = _organizer(conn, group_id, user_id)
    if g["status"] != "open":
        raise ConflictError("این سفارش گروهی قبلاً قفل یا لغو شده است", code="group_not_open")
    units = conn.execute("SELECT COALESCE(SUM(quantity), 0) FROM staff_group_order_items WHERE group_order_id = ?",
                         (group_id,)).fetchone()[0]
    if not units:
        raise ConflictError("سبد گروهی هنوز خالی است", code="group_empty")
    now = _now()
    if conn.execute("UPDATE staff_group_orders SET status = 'locked', locked_at = ?, updated_at = ? WHERE id = ? AND status = 'open'",
                    (now, now, group_id)).rowcount != 1:
        raise ConflictError("این سفارش گروهی قبلاً قفل یا لغو شده است", code="group_not_open")
    group_discount_service.on_lock(conn, group_id, int(units))
    for m in conn.execute("SELECT user_id FROM staff_group_order_members WHERE group_order_id = ?", (group_id,)).fetchall():
        notify(conn, m["user_id"], "staff_group_locked", f"سفارش گروهی «{g['title']}» نهایی شد",
               "سهم خود را به سبد پرسنلی منتقل و پرداخت کنید.", f"/benefits/group?id={group_id}")
    audit_service.record(conn, action="staff_group_order.locked", entity_type="staff_group_order", entity_id=group_id,
                         actor_user_id=user_id, metadata={"units": int(units)}, ip_address=ip_address)
    return detail(conn, user_id=user_id, group_id=group_id)


def cancel(conn, *, user_id: int, group_id: int, ip_address: str | None = None) -> dict:
    g = _organizer(conn, group_id, user_id)
    if g["status"] != "open":
        raise ConflictError("فقط سفارش گروهی باز قابل لغو است", code="group_not_open")
    if conn.execute("UPDATE staff_group_orders SET status = 'cancelled', updated_at = ? WHERE id = ? AND status = 'open'",
                    (_now(), group_id)).rowcount != 1:
        raise ConflictError("فقط سفارش گروهی باز قابل لغو است", code="group_not_open")
    audit_service.record(conn, action="staff_group_order.cancelled", entity_type="staff_group_order", entity_id=group_id,
                         actor_user_id=user_id, ip_address=ip_address)
    return detail(conn, user_id=user_id, group_id=group_id)


def _cart_quantities(conn, user_id: int) -> dict[int, int]:
    from app.services import cart_service
    cid = cart_service.active_cart_id(conn, user_id, shopping_mode.STAFF)
    return {r["product_id"]: int(r["quantity"]) for r in conn.execute("SELECT product_id, quantity FROM cart_items WHERE cart_id=?", (cid,))} if cid else {}


def move_share_to_cart(conn, *, user_id: int, group_id: int, ip_address: str | None = None) -> dict:
    """Locked group → put MY packs into MY «پرسنل سازمان» cart (all or nothing). Payment then follows the normal
    staff checkout: own welfare wallet / own credit allocation, decided by the server at checkout."""
    from app.services import cart_service
    g, me = _group_for_member(conn, group_id, user_id)
    if g["status"] != "locked":
        raise ConflictError("سرگروه هنوز سبد را نهایی نکرده است", code="group_not_locked")
    if me["share_status"] == "moved_to_cart":
        raise ConflictError("سهم شما قبلاً به سبد پرسنلی منتقل شده است", code="already_moved")
    access = shopping_mode.require(conn, user_id, shopping_mode.STAFF)
    if access["organization_id"] != g["organization_id"]:
        raise ConflictError("سبد پرسنلی شما به سازمان دیگری متصل است", code="staff_org_mismatch")
    rows = conn.execute("""SELECT i.quantity, p.slug FROM staff_group_order_items i JOIN packs p ON p.id = i.pack_id
                           WHERE i.member_id = ? AND i.quantity > 0 ORDER BY i.id""", (me["id"],)).fetchall()
    if not rows:
        raise ConflictError("سهم شما در این سفارش گروهی خالی است", code="share_empty")
    # Claim the share BEFORE touching the cart: two concurrent requests (different or no Idempotency-Key) can both
    # read share_status = 'open' on PostgreSQL; only the one whose conditional UPDATE matches may add the packs.
    now = _now()
    if conn.execute("UPDATE staff_group_order_members SET share_status = 'moved_to_cart', moved_at = ? "
                    "WHERE id = ? AND share_status = 'open'", (now, me["id"])).rowcount != 1:
        raise ConflictError("سهم شما قبلاً به سبد پرسنلی منتقل شده است", code="already_moved")
    before = _cart_quantities(conn, user_id)
    for r in rows:
        cart_service.add_pack_lines(conn, user_id=user_id, slug=r["slug"], count=int(r["quantity"]), mode=shopping_mode.STAFF)
    after = _cart_quantities(conn, user_id)
    group_discount_service.remember_share(conn, me["id"], {p: q - before.get(p, 0) for p, q in after.items() if q > before.get(p, 0)})
    audit_service.record(conn, action="staff_group_order.share_moved_to_cart", entity_type="staff_group_order",
                         entity_id=group_id, actor_user_id=user_id,
                         metadata={"packs": len(rows), "units": sum(int(r["quantity"]) for r in rows)}, ip_address=ip_address)
    return {"moved": True, "shopping_mode": shopping_mode.STAFF, "group": detail(conn, user_id=user_id, group_id=group_id)}
