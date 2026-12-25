"""Shared, fail-closed policy for customer-visible sale eligibility.

A SKU is sellable only through a verified seller offer: active supplier, fixed/bulk pricing on the
retail channel, price and stock confirmed within 24 hours, stock > 0, not expired — and REAL
provenance for both offer and supplier. TEST offers count only in an isolated COMMERCE_TEST_MODE.
Cart prices come from that offer (with quantity tiers), never from products.base_price_minor.
"""
from __future__ import annotations

import os
import sqlite3

try:
    from flask import current_app, has_app_context
except ImportError:  # pragma: no cover
    current_app = None
    has_app_context = lambda: False

from app.core.errors import ConflictError
from app.services import product_channel_policy as policy
from app.services import launch_policy
from app.services import sale_category_policy as category_policy

# Explicit go-live lock. Real sales additionally need a real payment gateway (see checkout_service).
STOREFRONT_SALES_ENABLED = False
MAX_CONFIRMATION_AGE_HOURS = 24

_ELIGIBLE_SQL = """
SELECT so.id, so.selling_price_minor,
       (so.stock_quantity - so.stock_reserved) AS available,
       so.min_order_quantity, so.max_order_quantity, so.lead_time_days, so.supplier_id, so.provenance
FROM seller_offers so
JOIN suppliers s ON s.id = so.supplier_id AND s.status = 'active'
WHERE so.product_id = ?
  AND so.status = 'active'
  AND so.pricing_mode IN ('fixed', 'bulk')
  AND so.channel IN ('retail', 'both')
  AND so.provenance IN ({prov}) AND s.provenance IN ({prov})
  AND (so.valid_until IS NULL OR so.valid_until >= date('now'))
  AND so.selling_price_minor > 0
  AND so.last_price_confirmed_at IS NOT NULL
  AND so.last_inventory_confirmed_at IS NOT NULL
  AND datetime(so.last_price_confirmed_at) >= datetime('now', '-24 hours')
  AND datetime(so.last_inventory_confirmed_at) >= datetime('now', '-24 hours')
  AND (so.stock_quantity - so.stock_reserved) > 0
ORDER BY so.selling_price_minor ASC, so.id ASC
LIMIT 1
"""


def _flag(name: str) -> bool:
    if has_app_context() and current_app.config.get(name) is not None:
        return bool(current_app.config.get(name))
    return os.environ.get(name) == "1"


def test_mode() -> bool:
    """Isolated E2E only: TEST suppliers/offers become sellable. Never set in production."""
    return _flag("COMMERCE_TEST_MODE")


def allowed_provenance() -> tuple[str, ...]:
    return ("real", "test") if test_mode() else ("real",)


def sales_enabled() -> bool:
    return STOREFRONT_SALES_ENABLED or _flag("STOREFRONT_SALES_ENABLED") or test_mode()


def _sql() -> str:
    sql = _ELIGIBLE_SQL.format(prov=",".join(f"'{p}'" for p in allowed_provenance())).replace("so.channel IN ('retail', 'both')", policy.offer_sql("so.product_id","so.channel","retail"))
    # LAUNCH V1 category lock (no-op when SALE_CATEGORY_ALLOWLIST is unset); kept before ORDER BY
    # because storefront_service.availability_map strips the ORDER BY/LIMIT tail.
    return sql.replace("\nORDER BY so.selling_price_minor ASC", category_policy.sql_condition("so.product_id") + "\nORDER BY so.selling_price_minor ASC", 1)


def _test_override_enabled() -> bool:
    if has_app_context():
        return bool(current_app.config.get("TEST_SALES_OVERRIDE", False))
    return os.environ.get("TEST_SALES_OVERRIDE") == "1"


_LEGACY_OVERRIDE_SQL = """SELECT 0 AS id, p.base_price_minor AS selling_price_minor,
       COALESCE(i.quantity_available, 0) AS available, 1 AS min_order_quantity, NULL AS max_order_quantity,
       NULL AS lead_time_days, NULL AS supplier_id, 'test' AS provenance
FROM products p LEFT JOIN inventory i ON i.product_id=p.id
WHERE p.id=? AND p.is_active=1 AND p.base_price_minor>0"""


def eligible_offer_conn(conn: sqlite3.Connection, product_id: int):
    if not launch_policy.product_allowed(conn, product_id):
        return None
    from app.services import inquiry_category_policy as inquiry
    if inquiry.product_inquiry_only(conn, product_id):
        return None  # inquiry-only category (owner order 2026-12-13): no sale price, no cart/checkout
    override = _test_override_enabled()
    if not sales_enabled() and not override:
        return None
    sql = _sql()
    scope = launch_policy.read(conn)
    if scope.get("enabled") is not False:
        ids = scope.get("supplier_ids", [])
        safe = ids if isinstance(ids, list) and all(type(i) is int and i > 0 for i in ids) else []
        sql = sql.replace("WHERE so.product_id = ?", "WHERE so.product_id = ? AND so.supplier_id IN (" + (",".join(str(i) for i in safe) or "NULL") + ")")
    offer = conn.execute(sql, (product_id,)).fetchone()
    if offer is None and override and launch_policy.category_ids(conn) is None:
        # Unit-test harness only (TEST_SALES_OVERRIDE): legacy base price + inventory.
        return conn.execute(_LEGACY_OVERRIDE_SQL + " AND " + policy.product_sql("p.id","retail") + category_policy.sql_condition("p.id"), (product_id,)).fetchone()
    return offer


def eligible_offer_db(db, product_id: int):
    with db.read_transaction() as conn:
        return eligible_offer_conn(conn, product_id)


def eligible_offers_db(db, product_ids) -> dict:
    """Resolve many catalog offers in ONE read transaction and a fixed number of queries.

    Same rules as eligible_offer_conn (launch scope, inquiry-only categories, supplier allowlist, category lock and
    channel policy come from the same SQL); tests/test_catalog_performance.py compares the two paths.
    No cache: price and stock remain authoritative on every request.
    """
    ids = list(dict.fromkeys(int(pid) for pid in product_ids))
    result: dict = {}
    if not ids:
        return result
    override = _test_override_enabled()
    if not sales_enabled() and not override:
        return result
    from app.services import inquiry_category_policy as inquiry
    with db.read_transaction() as conn:
        categories = launch_policy.category_ids(conn)
        if categories is not None:  # same check as launch_policy.product_allowed
            allowed: set[int] = set()
            for chunk in (ids[i:i + 900] for i in range(0, len(ids), 900)):
                marks = ",".join("?" * len(chunk))
                allowed |= {int(r["id"]) for r in conn.execute(
                    f"SELECT id, category_id FROM products WHERE id IN ({marks})", chunk) if r["category_id"] in categories}
            ids = [pid for pid in ids if pid in allowed]
        blocked = inquiry.inquiry_product_ids(conn, ids)
        ids = [pid for pid in ids if pid not in blocked]
        scope = launch_policy.read(conn)
        in_scope = ""
        if scope.get("enabled") is not False:
            suppliers = scope.get("supplier_ids", [])
            safe = suppliers if isinstance(suppliers, list) and all(type(i) is int and i > 0 for i in suppliers) else []
            in_scope = " AND so.supplier_id IN (" + (",".join(str(i) for i in safe) or "NULL") + ")"
        base = _sql().replace("SELECT so.id,", "SELECT so.product_id, so.id,", 1).replace("\nLIMIT 1", "")
        for chunk in (ids[i:i + 900] for i in range(0, len(ids), 900)):
            marks = ",".join("?" * len(chunk))
            sql = base.replace("WHERE so.product_id = ?", f"WHERE so.product_id IN ({marks}){in_scope}")
            for offer in conn.execute(sql, chunk).fetchall():
                result.setdefault(int(offer["product_id"]), offer)  # cheapest first, then lowest id
        if override:  # unit-test harness only: legacy base price
            for pid in ids:
                if pid not in result and (offer := eligible_offer_conn(conn, pid)) is not None:
                    result[pid] = offer
    return result


def unit_price(conn: sqlite3.Connection, offer, quantity: int, channel: str = "retail",
               organization_id: int | None = None) -> int:
    """Offer price for a quantity: the matching confirmed tier (organization contract first), else base."""
    if not offer["id"]:
        return int(offer["selling_price_minor"])
    live=conn.execute("SELECT product_id,channel FROM seller_offers WHERE id=?",(offer["id"],)).fetchone()
    if not live or channel not in policy.channels(policy.effective(conn,live["product_id"],live["channel"])):
        raise ConflictError("نوع عرضه Offer این قیمت‌گذاری را مجاز نمی‌کند",code="product_channel_unavailable")
    row = conn.execute(
        """SELECT unit_price_minor FROM offer_price_tiers
           WHERE offer_id=? AND channel=? AND min_qty<=? AND (max_qty IS NULL OR max_qty>=?)
             AND (organization_id IS NULL OR organization_id=?)
             AND datetime(confirmed_at) >= datetime('now', '-24 hours')
           ORDER BY organization_id IS NULL, min_qty DESC LIMIT 1""",
        (offer["id"], channel, quantity, quantity, organization_id)).fetchone()
    return int(row["unit_price_minor"]) if row else int(offer["selling_price_minor"])


def require_sale_eligible(conn: sqlite3.Connection, product_id: int):
    launch_policy.require_product(conn, product_id)
    from app.services import inquiry_category_policy as inquiry
    inquiry.require_not_inquiry(conn, product_id)
    offer = eligible_offer_conn(conn, product_id)
    if offer is None and not category_policy.product_allowed(conn, product_id):
        raise ConflictError(
            "این کالا فعلاً در فهرست فروش نیست؛ به‌زودی عرضه می‌شود",
            code="category_not_on_sale",
            details={"product_id": product_id},
        )
    if offer is None:
        raise ConflictError(
            "قیمت و موجودی این کالا هنوز برای فروش تأیید نشده است",
            code="product_sale_unverified",
            details={"product_id": product_id},
        )
    return offer
