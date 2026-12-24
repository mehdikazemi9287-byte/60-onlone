#!/usr/bin/env python3
"""Load the labelled test goods once (owner order 2026-12-23) and switch them on.

Runs at container start. Does nothing in production, in tests, or when the goods were loaded before, so switching the
test catalog off in the admin API stays off after a restart. Usage: python -m scripts.load_test_catalog [--force]
"""
from __future__ import annotations

import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import load_settings  # noqa: E402
from app.core.db import make_backend  # noqa: E402
from app.core.migrator import _split_pg_statements  # noqa: E402
from app.services import test_catalog, text_norm  # noqa: E402

DATA = Path(test_catalog.__file__).with_name("test_catalog.sql")
EXTRA = Path(test_catalog.__file__).with_name("test_goods_extra.json")
PRICES = Path(test_catalog.__file__).with_name("test_prices.json")


def load(db) -> dict | None:
    with db.write_transaction() as conn:
        if conn.execute("SELECT COUNT(*) AS n FROM test_catalog").fetchone()["n"]:
            return None
        for statement in _split_pg_statements(DATA.read_text(encoding="utf-8")):
            conn.execute(statement)
        return test_catalog.switch(conn, True)


def load_extra(db) -> int:
    """Add test goods for shelves that are still empty (owner order 2026-12-24). Row: [code, category, name, brand, rial, specs].

    Only missing codes are added. While the test catalog is switched off, new goods stay hidden too.
    """
    with db.write_transaction() as conn:
        on, added = int(test_catalog.enabled(conn)), 0
        for code, slug, name, brand, price, specs in json.loads(EXTRA.read_text(encoding="utf-8")):
            category = conn.execute("SELECT id FROM categories WHERE slug=?", (slug,)).fetchone()
            if not category or conn.execute("SELECT 1 FROM master_products WHERE public_product_id=?", (code,)).fetchone():
                continue
            conn.execute(
                "INSERT INTO master_products (public_product_id, canonical_name_fa, brand, category, specifications_json, status, provenance) "
                "VALUES (?,?,?,?,?,'active','test')", (code, name, brand, slug, json.dumps(specs, ensure_ascii=False)))
            mid = conn.execute("SELECT id FROM master_products WHERE public_product_id=?", (code,)).fetchone()["id"]
            conn.execute(
                "INSERT INTO products (slug, sku, title_fa, brand_fa, category_id, base_price_minor, master_product_id, provenance, is_active) "
                "VALUES (?,?,?,?,?,0,?,'test',?)", (code, code, name, brand or "", category["id"], mid, on))
            conn.execute("INSERT INTO test_catalog (master_product_id, kind, price_minor) VALUES (?,'good',?)", (mid, price))
            added += 1
        return added


def _same(listed: str, *names: str | None) -> bool:
    a = text_norm.normalize(listed)
    return any(a == b or (len(a) >= 28 and b.startswith(a)) for b in map(text_norm.normalize, names))


def load_prices(db) -> int:
    """Add test prices for real goods that have none (owner approval 2026-12-23). Row: [listing id, name, rial].

    A negative listing id is a master product, a positive one a product. The name must still match, an existing row is
    never changed, and the on/off switch is left as it is. Repeating the load adds nothing.
    """
    with db.write_transaction() as conn:
        have = {r["master_product_id"] for r in conn.execute("SELECT master_product_id FROM test_catalog")}
        masters = {r["id"]: r["canonical_name_fa"] for r in conn.execute(
            "SELECT id, canonical_name_fa FROM master_products WHERE provenance='real'")}
        products = {r["id"]: r for r in conn.execute(
            "SELECT p.id, p.title_fa, p.master_product_id, f.title_fa AS family FROM products p "
            "JOIN master_products m ON m.id=p.master_product_id LEFT JOIN product_families f ON f.id=m.family_id")}
        now, added = datetime.now(timezone.utc).isoformat(), 0
        for listing_id, name, price in json.loads(PRICES.read_text(encoding="utf-8")):
            product = products.get(listing_id)
            mid = -listing_id if listing_id < 0 else product["master_product_id"] if product else None
            if mid not in masters or mid in have or not _same(name, masters[mid], *([product["title_fa"], product["family"]] if product else [])):
                continue
            conn.execute("INSERT INTO test_catalog (master_product_id, kind, price_minor, specs_json) VALUES (?,'price',?,'{}')", (mid, price))
            conn.execute("UPDATE master_products SET updated_at=? WHERE id=?", (now, mid))  # storefront cache key
            have.add(mid)
            added += 1
        return added


def main() -> int:
    if os.environ.get("APP_ENV") != "staging" and "--force" not in sys.argv:
        print("test catalog: skipped (only on the staging-mode site)")
        return 0
    db = make_backend(load_settings().database_url)
    print("test catalog:", load(db) or "already loaded", "| test goods added:", load_extra(db), "| test prices added:", load_prices(db))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
