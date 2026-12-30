"""Stitch 075 / 007 — what a shop shows about itself, who follows it, and its request to be paid.

A licence is public only after an admin checked it. A settlement request moves no money: it puts the shop in finance's queue,
and the payout still goes through settlement batches (two people, bank reference).
"""
from __future__ import annotations

from app.core.errors import ConflictError, NotFoundError, ValidationError
from app.services import audit_service, seller_shop_service as shops, shop_file_service

TERMS_MAX, MAX_LICENCES = 2000, 10
_NOW = "strftime('%Y-%m-%dT%H:%M:%fZ','now')"


def _text(value, label: str, lo: int, hi: int) -> str | None:
    t = value.strip() if isinstance(value, str) else ""
    if not lo <= len(t) <= hi:
        raise ValidationError(f"{label} باید بین {lo} تا {hi} نویسه باشد")
    return t or None


def details(conn, supplier_id: int, *, private: bool = False) -> dict:
    d = conn.execute("SELECT wholesale_terms, delivery_terms FROM shop_booth_details WHERE supplier_id=?", (supplier_id,)).fetchone()
    lic = conn.execute("SELECT id, title, number, status, note FROM shop_licences WHERE supplier_id=? AND "
                       + ("status<>'withdrawn'" if private else "status='approved'") + " ORDER BY id", (supplier_id,)).fetchall()
    keys = ("id", "title", "number", "status", "note") if private else ("title", "number")
    return {"wholesale_terms": d["wholesale_terms"] if d else None, "delivery_terms": d["delivery_terms"] if d else None,
            "licences": [{k: r[k] for k in keys} for r in lic],
            "followers": conn.execute("SELECT COUNT(*) FROM shop_follows WHERE supplier_id=?", (supplier_id,)).fetchone()[0]}


def save_terms(conn, *, supplier_id: int, data: dict) -> dict:
    w, d = _text(data.get("wholesale_terms"), "شرایط فروش عمده", 0, TERMS_MAX), _text(data.get("delivery_terms"), "شرایط ارسال", 0, TERMS_MAX)
    conn.execute(f"INSERT INTO shop_booth_details (supplier_id, wholesale_terms, delivery_terms) VALUES (?,?,?) ON CONFLICT(supplier_id) "
                 f"DO UPDATE SET wholesale_terms=excluded.wholesale_terms, delivery_terms=excluded.delivery_terms, updated_at={_NOW}", (supplier_id, w, d))
    return details(conn, supplier_id, private=True)


def add_licence(conn, *, supplier_id: int, data: dict) -> dict:
    if conn.execute("SELECT COUNT(*) FROM shop_licences WHERE supplier_id=? AND status IN ('pending','approved')", (supplier_id,)).fetchone()[0] >= MAX_LICENCES:
        raise ConflictError(f"حداکثر {MAX_LICENCES} مجوز ثبت می‌شود")
    conn.execute("INSERT INTO shop_licences (supplier_id, title, number) VALUES (?,?,?)",
                 (supplier_id, _text(data.get("title"), "نام مجوز", 3, 120), _text(data.get("number"), "شمارهٔ مجوز", 2, 60)))
    return details(conn, supplier_id, private=True)


def withdraw_licence(conn, *, supplier_id: int, licence_id: int) -> dict:
    if not conn.execute("UPDATE shop_licences SET status='withdrawn' WHERE id=? AND supplier_id=? AND status<>'withdrawn'", (licence_id, supplier_id)).rowcount:
        raise NotFoundError("مجوز یافت نشد")
    return details(conn, supplier_id, private=True)


def pending_licences(conn) -> list[dict]:
    return [dict(r) for r in conn.execute(
        "SELECT l.id, l.title, l.number, l.created_at, l.supplier_id, COALESCE(s.shop_title, s.display_name) AS shop FROM shop_licences l "
        "JOIN suppliers s ON s.id=l.supplier_id WHERE l.status='pending' ORDER BY l.id LIMIT 200")]


def decide_licence(conn, *, licence_id: int, actor: int, data: dict, ip: str | None) -> None:
    decision = data.get("decision")
    if decision not in ("approve", "reject"):
        raise ValidationError("تصمیم نامعتبر است")
    note = _text(data.get("note"), "دلیل رد", 3, 300) if decision == "reject" else None
    if not conn.execute(f"UPDATE shop_licences SET status=?, note=?, decided_by=?, decided_at={_NOW} WHERE id=? AND status='pending'",
                        ("approved" if decision == "approve" else "rejected", note, actor, licence_id)).rowcount:
        raise ConflictError("این مجوز قبلاً بررسی شده است")
    audit_service.record(conn, action=f"shop.licence_{decision}", entity_type="shop_licence", entity_id=licence_id, actor_user_id=actor, ip_address=ip, metadata={"note": note})


# ── public booth ──
def _active_shop(conn, slug: str):
    s = conn.execute("SELECT id FROM suppliers WHERE shop_slug=? AND status='active' AND onboarding_stage='approved'", (slug,)).fetchone()
    if s is None:
        raise NotFoundError("غرفه یافت نشد")
    return int(s["id"])


def booth(conn, slug: str) -> dict:
    """Everything on the booth page besides the goods list; only published packs and approved buyer reviews."""
    from app.services import product_review_service as reviews
    from app.services import sale_eligibility as se
    sid = _active_shop(conn, slug)
    prov = ",".join(f"'{p}'" for p in se.allowed_provenance())
    products = ("SELECT p.id FROM products p JOIN seller_offers o ON o.product_id=p.id WHERE o.supplier_id=? AND o.status='active' AND p.is_active=1")
    agg = conn.execute(f"SELECT COUNT(*) AS n, SUM(rating) AS s FROM product_reviews WHERE status='approved' AND product_id IN ({products})", (sid,)).fetchone()
    rows = conn.execute(f"SELECT r.id, r.rating, r.body, r.created_at, u.full_name, p.title_fa, p.slug FROM product_reviews r JOIN users u ON u.id=r.user_id "
                        f"JOIN products p ON p.id=r.product_id WHERE r.status='approved' AND r.product_id IN ({products}) ORDER BY r.id DESC LIMIT 6", (sid,)).fetchall()
    packs = conn.execute(f"SELECT DISTINCT k.slug, k.title_fa, k.image_url FROM packs k JOIN pack_items i ON i.pack_id=k.id JOIN products p ON p.master_product_id=i.master_product_id "
                         f"WHERE k.status='published' AND k.provenance IN ({prov}) AND p.id IN ({products}) ORDER BY k.title_fa LIMIT 8", (sid,)).fetchall()
    return {**details(conn, sid), "shipping": shipping(conn, sid), "files": shop_file_service.public(conn, sid), "packs": [dict(r) for r in packs],
            "reviews": {"count": int(agg["n"]), "average": round(int(agg["s"]) / int(agg["n"]), 1) if agg["n"] else None,
                        "items": [{"id": r["id"], "rating": r["rating"], "body": r["body"], "created_at": r["created_at"], "product_title": r["title_fa"], "product_slug": r["slug"],
                                   "author": reviews.ANONYMOUS_FA if reviews._extras(conn, r["id"])["anonymous"] else reviews.display_name(r["full_name"])} for r in rows]}}


def shipping(conn, supplier_id: int) -> dict | None:
    """Where the booth ships, only from what is recorded on its live offers (migration 0118); None = nothing recorded."""
    rows = conn.execute("SELECT ship_scope, COUNT(*) AS n FROM seller_offers WHERE supplier_id=? AND status='active' GROUP BY ship_scope", (supplier_id,)).fetchall()
    by = {r["ship_scope"]: r["n"] for r in rows}
    if not by.get("country") and not by.get("provinces"):
        return None
    names = [r["name_fa"] for r in conn.execute(
        "SELECT DISTINCT p.name_fa, p.sort_order FROM seller_offer_provinces x JOIN seller_offers o ON o.id=x.offer_id JOIN network_provinces p ON p.id=x.province_id "
        "WHERE o.supplier_id=? AND o.status='active' AND o.ship_scope='provinces' ORDER BY p.sort_order", (supplier_id,))]
    return {"country": bool(by.get("country")), "provinces": names, "all_goods": len(by) == 1}


def follow(conn, *, slug: str, user_id: int, on: bool | None = None) -> dict:
    sid = _active_shop(conn, slug)
    if on is True:
        conn.execute("INSERT INTO shop_follows (user_id, supplier_id) VALUES (?,?) ON CONFLICT(user_id, supplier_id) DO NOTHING", (user_id, sid))
    elif on is False:
        conn.execute("DELETE FROM shop_follows WHERE user_id=? AND supplier_id=?", (user_id, sid))
    return {"following": conn.execute("SELECT 1 FROM shop_follows WHERE user_id=? AND supplier_id=?", (user_id, sid)).fetchone() is not None,
            "followers": conn.execute("SELECT COUNT(*) FROM shop_follows WHERE supplier_id=?", (sid,)).fetchone()[0]}


def notify_followers(conn, *, supplier_id: int, product_title: str, product_slug: str) -> None:
    from app.services.commerce_ops_service import notify
    s = conn.execute("SELECT COALESCE(shop_title, display_name) AS t FROM suppliers WHERE id=?", (supplier_id,)).fetchone()
    for r in conn.execute("SELECT user_id FROM shop_follows WHERE supplier_id=? ORDER BY user_id LIMIT 2000", (supplier_id,)).fetchall():
        notify(conn, r["user_id"], "shop_new_product", f"کالای تازه در غرفهٔ {s['t']}", product_title, f"/products/{product_slug}")


# ── settlement request ──
def my_requests(conn, supplier_id: int) -> list[dict]:
    return [dict(r) for r in conn.execute("SELECT id, amount_minor, note, status, answer, created_at, handled_at FROM settlement_requests WHERE supplier_id=? ORDER BY id DESC LIMIT 20", (supplier_id,))]


def request_settlement(conn, *, supplier_id: int, user_id: int, data: dict, ip: str | None) -> list[dict]:
    if not conn.execute("SELECT 1 FROM supplier_users WHERE supplier_id=? AND user_id=? AND role='owner' AND status='active'", (supplier_id, user_id)).fetchone():
        from app.core.errors import PermissionError_
        raise PermissionError_("درخواست تسویه با مالک غرفه است")
    s = conn.execute("SELECT sheba, payout_hold FROM suppliers WHERE id=?", (supplier_id,)).fetchone()
    if not s["sheba"]:
        raise ConflictError("اول شمارهٔ شبا را ثبت کنید", code="sheba_required")
    if s["payout_hold"]:
        raise ConflictError("شبای تازه هنوز تأیید نشده است؛ بعد از تأیید دوباره درخواست بدهید", code="payout_hold")
    if conn.execute("SELECT 1 FROM settlement_requests WHERE supplier_id=? AND status='open'", (supplier_id,)).fetchone():
        raise ConflictError("یک درخواست تسویهٔ باز دارید", code="request_open")
    ready = shops.balance(conn, supplier_id=supplier_id)["ready_minor"]
    if ready <= 0:
        raise ConflictError("هنوز مبلغ قابل تسویه ندارید", code="nothing_to_settle")
    rid = conn.execute("INSERT INTO settlement_requests (supplier_id, requested_by, amount_minor, note) VALUES (?,?,?,?)",
                       (supplier_id, user_id, ready, _text(data.get("note"), "توضیح", 0, 500))).lastrowid
    audit_service.record(conn, action="settlement.requested", entity_type="settlement_request", entity_id=rid, actor_user_id=user_id, ip_address=ip, metadata={"supplier_id": supplier_id, "amount_minor": str(ready)})
    return my_requests(conn, supplier_id)


def open_requests(conn) -> list[dict]:
    out = [dict(r) for r in conn.execute("SELECT r.id, r.supplier_id, r.amount_minor, r.note, r.created_at, COALESCE(s.shop_title, s.display_name) AS shop, s.payout_hold "
                                         "FROM settlement_requests r JOIN suppliers s ON s.id=r.supplier_id WHERE r.status='open' ORDER BY r.id")]
    for r in out:
        r["ready_minor"] = shops.balance(conn, supplier_id=r["supplier_id"])["ready_minor"]
    return out


def answer_request(conn, *, request_id: int, actor: int, data: dict, ip: str | None) -> None:
    from app.services.commerce_ops_service import notify
    decision = data.get("decision")
    if decision not in ("done", "declined"):
        raise ValidationError("نتیجه نامعتبر است")
    answer = _text(data.get("answer"), "پاسخ", 3 if decision == "declined" else 0, 500)
    r = conn.execute("SELECT * FROM settlement_requests WHERE id=?", (request_id,)).fetchone()
    if r is None or r["status"] != "open":
        raise ConflictError("این درخواست باز نیست")
    if decision == "done" and not conn.execute("SELECT 1 FROM settlement_batches WHERE supplier_id=? AND status='completed' AND replace(updated_at,' ','T')>=substr(?,1,19)",
                                               (r["supplier_id"], r["created_at"])).fetchone():
        raise ConflictError("بعد از این درخواست هنوز تسویه‌ای با مرجع بانکی ثبت نشده است؛ اول دستهٔ تسویه را کامل کنید", code="no_completed_batch")
    conn.execute(f"UPDATE settlement_requests SET status=?, answer=?, handled_by=?, handled_at={_NOW} WHERE id=?", (decision, answer, actor, request_id))
    audit_service.record(conn, action=f"settlement.request_{decision}", entity_type="settlement_request", entity_id=request_id, actor_user_id=actor, ip_address=ip, metadata={"answer": answer})
    notify(conn, r["requested_by"], "wallet", "درخواست تسویه انجام شد" if decision == "done" else "درخواست تسویه رد شد", answer, "/supplier/shop")
