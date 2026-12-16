"""Shipping estimate for a published ready basket (سبد آماده) — audit item 7, first missing pack-builder API.

Builds parcels from the pack's items × the requested basket count, each item resolved to the product that has the
cheapest active offer for its master product, then reuses the public tariff quote. Read-only; nothing is stored.
Prices are an estimate («برآورد»); internal carrier cost is never returned (public_option strips it).
"""
from __future__ import annotations

import sqlite3

from app.core.errors import NotFoundError, ValidationError
from app.services import shipping_rate_service

MAX_BASKETS = 500


def pack_parcels(conn: sqlite3.Connection, slug: str, baskets: int) -> tuple[dict, list[dict], list[str]]:
    if isinstance(baskets, bool) or not isinstance(baskets, int) or not 1 <= baskets <= MAX_BASKETS:
        raise ValidationError(f"تعداد سبد باید بین ۱ و {MAX_BASKETS} باشد", code="invalid_quantity")
    pack = conn.execute("SELECT id, slug, title_fa FROM packs WHERE slug = ? AND status = 'published'",
                        (slug,)).fetchone()
    if pack is None:
        raise NotFoundError("سبد آماده یافت نشد", code="pack_not_found")
    parcels: list[dict] = []
    missing: list[str] = []
    rows = conn.execute(
        "SELECT pi.master_product_id, pi.quantity, mp.canonical_name_fa FROM pack_items pi "
        "JOIN master_products mp ON mp.id = pi.master_product_id WHERE pi.pack_id = ? AND pi.required = 1 "
        "ORDER BY pi.sort_order, pi.id", (pack["id"],)).fetchall()
    for r in rows:
        offer = conn.execute(
            "SELECT so.product_id, so.id AS offer_id FROM seller_offers so JOIN products p ON p.id = so.product_id "
            "WHERE p.master_product_id = ? AND so.status = 'active' ORDER BY so.selling_price_minor, so.id LIMIT 1",
            (r["master_product_id"],)).fetchone()
        if offer is None:
            missing.append(r["canonical_name_fa"])
            continue
        parcels.append({"product_id": int(offer["product_id"]), "seller_offer_id": int(offer["offer_id"]),
                        "quantity": int(r["quantity"]) * baskets})
    return dict(pack), parcels, missing


def estimate(conn: sqlite3.Connection, slug: str, destination, baskets: int, *, strategy: str = "cheapest") -> dict:
    pack, parcels, missing = pack_parcels(conn, slug, baskets)
    base = {"pack": {"slug": pack["slug"], "title_fa": pack["title_fa"]}, "baskets": baskets, "label_fa": "برآورد"}
    if missing or not parcels:
        # Honest answer instead of a partial price: some items have no active offer yet.
        return {**base, "available": False, "reason_fa": "برای برخی اقلام هنوز پیشنهاد فعال ثبت نشده است؛ "
                "هزینهٔ ارسال در پاسخ استعلام اعلام می‌شود.", "missing_items": missing}
    from app.api.v1.logistics_v2 import _origin_from_items  # same origin rule as the public quote
    origin = _origin_from_items(conn, parcels)
    result = shipping_rate_service.quote_shipping(conn, origin, destination, parcels, strategy=strategy)
    return {**base, "available": True, "strategy": result["strategy"],
            "selected": shipping_rate_service.public_option(result["selected"]),
            "options": [shipping_rate_service.public_option(o) for o in result["options"]]}
