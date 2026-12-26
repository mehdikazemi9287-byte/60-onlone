"""Temporary test goods and prices (owner order 2026-12-23), kept apart from the real catalog and switched off in one step.

Two kinds of rows in ``test_catalog``:
* ``good``  – a product that exists only for the test (provenance 'test', «(تست)» in its name). It is listed and has
              specs and a test price, but it can never be ordered and is never offered to search engines.
* ``price`` – a real product that has no price yet: only a labelled test price (and specs, when none are recorded).
              The product row, its offers and its order rules are not touched.
Switching off hides every test good and every test price. Nothing is deleted.
"""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

MESSAGE_FA = "این کالا برای تست سایت است؛ قیمت و مشخصات آن نمونه است و فروخته نمی‌شود."


# A test price disappears as soon as the brand's own price is known (scripts/sync_pooya_protein.py) and still fresh.
# Pouya Protein never shows one (owner decision 2026-12-26): its goods have the brand's price or are by inquiry. Rows stay stored.
_NO_REAL_PRICE = """ WHERE NOT (kind='price' AND (master_product_id IN (SELECT id FROM master_products WHERE brand='پویا پروتئین')
    OR master_product_id IN (SELECT cp.master_product_id FROM catalog_publications cp
    WHERE cp.price_status='verified' AND cp.verified_price_minor IS NOT NULL AND cp.updated_at >= ?)))"""


def _since() -> str:
    return (datetime.now(timezone.utc) - timedelta(days=3)).strftime("%Y-%m-%dT%H:%M:%SZ")


SITE_PRICED_BRAND = "پویا پروتئین"


def brand_priced_ids(conn) -> set[int]:
    """Goods priced only from their brand's own site; without such a price they are by inquiry."""
    return {r["id"] for r in conn.execute("SELECT id FROM master_products WHERE brand=?", (SITE_PRICED_BRAND,))}


def enabled(conn) -> bool:
    r = conn.execute("SELECT enabled FROM test_catalog_state WHERE id=1").fetchone()
    return bool(r and r["enabled"])


def rows(conn) -> dict[int, dict]:
    """{master_product_id: {kind, price_minor, specs}}; empty when the switch is off."""
    if not enabled(conn):
        return {}
    return {r["master_product_id"]: {"kind": r["kind"], "price_minor": r["price_minor"], "specs": json.loads(r["specs_json"] or "{}")}
            for r in conn.execute("SELECT master_product_id, kind, price_minor, specs_json FROM test_catalog" + _NO_REAL_PRICE, (_since(),))}


def goods(conn) -> set[int]:
    """Product ids of the test-only goods."""
    return {r["id"] for r in conn.execute("SELECT p.id FROM products p JOIN test_catalog t ON t.master_product_id=p.master_product_id WHERE t.kind='good'")}


def one(conn, master_product_id: int | None) -> dict | None:
    if not enabled(conn):
        return None
    r = conn.execute("SELECT kind, price_minor, specs_json FROM test_catalog" + _NO_REAL_PRICE + " AND master_product_id=?", (_since(), master_product_id)).fetchone()
    return {"kind": r["kind"], "price_minor": r["price_minor"], "specs": json.loads(r["specs_json"] or "{}")} if r else None


def switch(conn, on: bool) -> dict:
    now = datetime.now(timezone.utc).isoformat()
    conn.execute("UPDATE test_catalog_state SET enabled=?, updated_at=? WHERE id=1", (int(on), now))
    conn.execute("UPDATE products SET is_active=? WHERE master_product_id IN (SELECT master_product_id FROM test_catalog WHERE kind='good')", (int(on),))
    # The storefront cache is keyed on master_products.updated_at.
    conn.execute("UPDATE master_products SET updated_at=? WHERE id IN (SELECT master_product_id FROM test_catalog)", (now,))
    return status(conn)


def status(conn) -> dict:
    n = {r["kind"]: r["n"] for r in conn.execute("SELECT kind, COUNT(*) AS n FROM test_catalog GROUP BY kind")}
    return {"enabled": enabled(conn), "goods": n.get("good", 0), "prices": n.get("price", 0)}
