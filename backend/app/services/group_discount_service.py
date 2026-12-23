"""Group-purchase discount (Stitch 85 / owner 2026-12-23): the owner's table of «from N packs → X percent» and who bears the cost.

* The tier is chosen from the total packs of the group when the organiser locks it, and is snapshotted then.
* A member gets the percentage on his own share while the whole share is still in his «پرسنل سازمان» cart, in one order only.
* It comes off the merchandise subtotal before VAT, like a discount code. The order keeps it in ``code_discount_minor`` with no
  code id (codes are personal-mode only, so the two never meet), so receipts and exports already show it.
* Payer shares are a report for settlement. Nothing is taken from a seller or an organization automatically.
"""
from __future__ import annotations

import json

from app.core.errors import ConflictError, NotFoundError, ValidationError
from app.services import audit_service
from app.services.org_money_service import text
from app.services.site_ops_service import _stamp, iso, now

OPEN_INTENTS = ("pending", "authorized")


def _tier_payers(conn, tier_id: int) -> list[dict]:
    return [dict(r) for r in conn.execute("SELECT p.payer_id, d.title, p.share_bps FROM group_discount_tier_payers p JOIN discount_payers d ON d.id=p.payer_id WHERE p.tier_id=? AND p.share_bps>0 ORDER BY p.payer_id", (tier_id,))]


def _live(conn) -> list:
    at = iso(now())
    return conn.execute("SELECT * FROM group_discount_tiers WHERE is_active=1 AND (starts_at IS NULL OR starts_at<=?) AND (ends_at IS NULL OR ends_at>?) ORDER BY min_units", (at, at)).fetchall()


def admin_view(conn) -> dict:
    tiers = [dict(r) | {"is_active": bool(r["is_active"]), "payers": _tier_payers(conn, r["id"])} for r in conn.execute("SELECT id, min_units, percent_bps, starts_at, ends_at, is_active FROM group_discount_tiers ORDER BY is_active DESC, min_units, id")]
    costs = [dict(r) for r in conn.execute(
        "SELECT d.title, COUNT(*) AS orders, SUM(c.amount_minor) AS amount_minor FROM group_discount_costs c JOIN discount_payers d ON d.id=c.payer_id JOIN orders o ON o.id=c.order_id "
        "WHERE o.status NOT IN ('cancelled','refunded') GROUP BY d.id, d.title ORDER BY d.id")]
    return {"tiers": tiers, "payers": [dict(r) | {"is_active": bool(r["is_active"])} for r in conn.execute("SELECT id, title, is_active FROM discount_payers ORDER BY id")], "costs": costs}


def save_payer(conn, data: dict, actor: int, payer_id: int | None = None) -> None:
    title, active = text(data.get("title"), "نام نقش", 2, 60), data.get("is_active", True)
    if not isinstance(active, bool):
        raise ValidationError("وضعیت نامعتبر است")
    if conn.execute("SELECT 1 FROM discount_payers WHERE title=? AND id<>?", (title, payer_id or 0)).fetchone():
        raise ConflictError("این نقش قبلاً ثبت شده است")
    if payer_id is None:
        payer_id = conn.execute("INSERT INTO discount_payers (title) VALUES (?)", (title,)).lastrowid
    else:
        if not active and conn.execute("SELECT 1 FROM group_discount_tier_payers p JOIN group_discount_tiers t ON t.id=p.tier_id WHERE p.payer_id=? AND p.share_bps>0 AND t.is_active=1", (payer_id,)).fetchone():
            raise ConflictError("این نقش در یک پلهٔ فعال سهم دارد؛ اول آن پله را عوض کنید")
        if not conn.execute("UPDATE discount_payers SET title=?, is_active=? WHERE id=?", (title, int(active), payer_id)).rowcount:
            raise NotFoundError("نقش یافت نشد")
    audit_service.record(conn, actor_user_id=actor, action="group_discount.payer_saved", entity_type="discount_payer", entity_id=str(payer_id), metadata={"title": title, "is_active": active})


def save_tier(conn, data: dict, actor: int, tier_id: int | None = None) -> None:
    units, bps, active, payers = data.get("min_units"), data.get("percent_bps"), data.get("is_active", True), data.get("payers")
    if type(units) is not int or not 1 <= units <= 1_000_000 or type(bps) is not int or not 1 <= bps <= 9900 or not isinstance(active, bool):
        raise ValidationError("تعداد باید مثبت و درصد بین ۰٫۰۱ تا ۹۹ باشد")
    if not isinstance(payers, list) or not payers or any(not isinstance(p, dict) or type(p.get("payer_id")) is not int or type(p.get("share_bps")) is not int or not 0 < p["share_bps"] <= 10000 for p in payers):
        raise ValidationError("دست‌کم یک پرداخت‌کننده با سهمش وارد کنید")
    ids = {p["payer_id"] for p in payers}
    if len(ids) != len(payers) or sum(p["share_bps"] for p in payers) != 10000:
        raise ValidationError("جمع سهم پرداخت‌کننده‌ها باید ۱۰۰ درصد باشد")
    if any(not conn.execute("SELECT 1 FROM discount_payers WHERE id=? AND is_active=1", (i,)).fetchone() for i in ids):
        raise ValidationError("پرداخت‌کننده نامعتبر یا غیرفعال است")
    start = _stamp(data["starts_at"], "زمان شروع") if data.get("starts_at") else None
    end = _stamp(data["ends_at"], "زمان پایان") if data.get("ends_at") else None
    if start and end and end <= start:
        raise ValidationError("پایان باید بعد از شروع باشد")
    if active and conn.execute("SELECT 1 FROM group_discount_tiers WHERE is_active=1 AND min_units=? AND id<>?", (units, tier_id or 0)).fetchone():
        raise ConflictError("برای این تعداد یک پلهٔ فعال دیگر هست")
    v = (units, bps, start, end, int(active), actor)
    if tier_id is None:
        tier_id = conn.execute("INSERT INTO group_discount_tiers (min_units, percent_bps, starts_at, ends_at, is_active, updated_by) VALUES (?,?,?,?,?,?)", v).lastrowid
    elif not conn.execute("UPDATE group_discount_tiers SET min_units=?, percent_bps=?, starts_at=?, ends_at=?, is_active=?, updated_by=?, updated_at=? WHERE id=?", (*v, iso(now()), tier_id)).rowcount:
        raise NotFoundError("پله یافت نشد")
    conn.execute("UPDATE group_discount_tier_payers SET share_bps=0 WHERE tier_id=?", (tier_id,))
    for p in payers:
        conn.execute("INSERT INTO group_discount_tier_payers (tier_id, payer_id, share_bps) VALUES (?,?,?) ON CONFLICT (tier_id, payer_id) DO UPDATE SET share_bps=excluded.share_bps", (tier_id, p["payer_id"], p["share_bps"]))
    audit_service.record(conn, actor_user_id=actor, action="group_discount.tier_saved", entity_type="group_discount_tier", entity_id=str(tier_id), metadata={"min_units": units, "percent_bps": bps, "is_active": active, "payers": payers})


def group_view(conn, group_id: int, status: str, units: int) -> dict | None:
    """What members see: the tiers and their own percentage. Never who bears the cost."""
    if status == "locked":
        g = conn.execute("SELECT percent_bps FROM group_order_discounts WHERE group_order_id=?", (group_id,)).fetchone()
        return {"percent_bps": g["percent_bps"], "tiers": []} if g else None
    tiers = [{"min_units": t["min_units"], "percent_bps": t["percent_bps"]} for t in _live(conn)] if status == "open" else []
    return {"percent_bps": max((t["min_units"], t["percent_bps"]) for t in tiers if t["min_units"] <= units)[1] if any(t["min_units"] <= units for t in tiers) else 0, "tiers": tiers} if tiers else None


def on_lock(conn, group_id: int, units: int) -> None:
    hit = [t for t in _live(conn) if t["min_units"] <= units]
    if hit:
        t = hit[-1]
        conn.execute("INSERT INTO group_order_discounts (group_order_id, tier_id, units, percent_bps, payers_json) VALUES (?,?,?,?,?)",
                     (group_id, t["id"], units, t["percent_bps"], json.dumps([[p["payer_id"], p["share_bps"]] for p in _tier_payers(conn, t["id"])])))


def remember_share(conn, member_id: int, quantities: dict[int, int]) -> None:
    for pid, q in quantities.items():
        conn.execute("INSERT INTO group_share_lines (member_id, product_id, quantity) VALUES (?,?,?)", (member_id, pid, q))


def for_cart(conn, *, user_id: int, organization_id, lines: list[dict]) -> dict | None:
    """Discounts of every moved, unpaid share that is still whole in this cart. {amount_minor, parts:[(member_id, amount)]}"""
    if not lines:
        return None
    have, price = {int(x["product_id"]): int(x["quantity"]) for x in lines}, {int(x["product_id"]): int(x["unit_price_minor"]) for x in lines}
    rows = conn.execute(
        "SELECT m.id, d.percent_bps FROM staff_group_order_members m JOIN staff_group_orders g ON g.id=m.group_order_id JOIN group_order_discounts d ON d.group_order_id=g.id "
        "WHERE m.user_id=? AND m.share_status='moved_to_cart' AND g.organization_id=? AND NOT EXISTS (SELECT 1 FROM group_discount_uses u JOIN payment_intents i ON i.id=u.payment_intent_id "
        "WHERE u.member_id=m.id AND (u.order_id IS NOT NULL OR i.status IN (?,?))) ORDER BY m.id", (user_id, organization_id, *OPEN_INTENTS)).fetchall()
    for m in rows:  # one share per order: the oldest that is whole
        share = {r["product_id"]: r["quantity"] for r in conn.execute("SELECT product_id, quantity FROM group_share_lines WHERE member_id=?", (m["id"],))}
        if share and all(have.get(p, 0) >= q for p, q in share.items()):
            amount = sum(price[p] * q for p, q in share.items()) * m["percent_bps"] // 10000
            if amount > 0:
                return {"member_id": m["id"], "percent_bps": m["percent_bps"], "amount_minor": amount}
    return None


def reserve(conn, *, intent_id: int, found: dict, amount_minor: int) -> None:
    conn.execute("UPDATE payment_intents SET code_discount_minor=? WHERE id=?", (amount_minor, intent_id))
    conn.execute("INSERT INTO group_discount_uses (payment_intent_id, member_id, amount_minor) VALUES (?,?,?)", (intent_id, found["member_id"], amount_minor))


def consume(conn, *, intent_id: int, order_id: int) -> int:
    u = conn.execute("SELECT u.*, d.payers_json FROM group_discount_uses u JOIN staff_group_order_members m ON m.id=u.member_id JOIN group_order_discounts d ON d.group_order_id=m.group_order_id WHERE u.payment_intent_id=?", (intent_id,)).fetchone()
    if u is None:
        return 0
    amount, left = int(u["amount_minor"]), int(u["amount_minor"])
    conn.execute("UPDATE orders SET code_discount_minor=? WHERE id=?", (amount, order_id))
    conn.execute("UPDATE group_discount_uses SET order_id=? WHERE payment_intent_id=?", (order_id, intent_id))
    payers = json.loads(u["payers_json"])
    for n, (pid, bps) in enumerate(payers):
        part = left if n == len(payers) - 1 else amount * bps // 10000
        left -= part
        conn.execute("INSERT INTO group_discount_costs (order_id, payer_id, amount_minor) VALUES (?,?,?)", (order_id, pid, part))
    return amount
