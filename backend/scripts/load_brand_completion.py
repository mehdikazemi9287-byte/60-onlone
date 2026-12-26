#!/usr/bin/env python3
"""Complete the Golestan and Tabiat brands once (owner approval 2026-12-26, docs/catalog/GOLESTAN-TABIAT-COMPLETE-2026-12-26-FA.md).

* new  – inquiry-only goods (no price, stock or offer is invented); a name that already exists for the brand is skipped.
* move – the shelf of an existing good; name and brand must match exactly. Old values go to audit_logs, so it can be undone.

Runs at container start on the staging/production site only, in one transaction, and never again once recorded:
later admin edits are not overwritten. Usage: python -m scripts.load_brand_completion [--force]
"""
from __future__ import annotations

import json
import os
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import load_settings  # noqa: E402
from app.core.db import make_backend  # noqa: E402
from app.services import test_catalog, text_norm as tn  # noqa: E402

DATA = Path(test_catalog.__file__).with_name("brand_completion_20261226.json")
ACTION = "catalog.brand_completion_20261226"


def _key(name: str, brand: str | None) -> tuple:
    return tn.compact(name), tn.canonical_brand(brand) if brand else None


def _audit(conn, entity_id, meta: dict, now: str) -> None:
    conn.execute("INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, metadata_json, created_at) VALUES (NULL,?,?,?,?,?)",
                 (ACTION, "master_product", str(entity_id), json.dumps(meta, ensure_ascii=False), now))


def load(db, data: dict | None = None) -> dict | None:
    data = data or json.loads(DATA.read_text(encoding="utf-8"))
    now = datetime.now(timezone.utc).isoformat()
    with db.write_transaction() as conn:
        if conn.execute("SELECT 1 FROM audit_logs WHERE action=?", (ACTION,)).fetchone():
            return None
        cats = {r["slug"]: r["id"] for r in conn.execute("SELECT id, slug FROM categories")}
        missing = sorted({i["category"] for i in data["new"] + data["move"]} - set(cats))
        if missing:  # all or nothing: nothing is written or recorded, so the next start tries again
            return {"error": "missing categories", "missing": missing}
        slug_of = {v: k for k, v in cats.items()}
        masters: dict[tuple, list] = {}
        for r in conn.execute("SELECT id, canonical_name_fa, brand, category, family_id FROM master_products WHERE provenance='real' AND status='active'"):
            masters.setdefault(_key(r["canonical_name_fa"], r["brand"]), []).append(dict(r))
        out = {"moved": 0, "added": 0, "skipped": []}

        for item in data["move"]:
            rows, slug = masters.get(_key(item["name"], item["brand"]), []), item["category"]
            if len(rows) != 1:
                out["skipped"].append("move: " + item["name"])
                continue
            m = rows[0]
            products = [dict(r) for r in conn.execute("SELECT id, category_id FROM products WHERE master_product_id=?", (m["id"],))]
            pub = conn.execute("SELECT category_slug FROM catalog_publications WHERE master_product_id=?", (m["id"],)).fetchone()
            family = conn.execute("SELECT category_id FROM product_families WHERE id=?", (m["family_id"],)).fetchone() if m["family_id"] else None
            if family and conn.execute("SELECT COUNT(*) AS n FROM master_products WHERE family_id=?", (m["family_id"],)).fetchone()["n"] > 1:
                out["skipped"].append("move (shared family): " + item["name"])
                continue
            _audit(conn, m["id"], {"kind": "move", "to": slug, "from_master": m["category"], "from_publication": pub["category_slug"] if pub else None,
                                   "from_products": {str(p["id"]): slug_of.get(p["category_id"]) for p in products},
                                   "from_family": slug_of.get(family["category_id"]) if family else None}, now)
            conn.execute("UPDATE master_products SET category=?, updated_at=? WHERE id=?", (slug, now, m["id"]))
            conn.execute("UPDATE products SET category_id=? WHERE master_product_id=?", (cats[slug], m["id"]))
            conn.execute("UPDATE catalog_publications SET category_slug=?, updated_at=? WHERE master_product_id=?", (slug, now, m["id"]))
            if family:
                conn.execute("UPDATE product_families SET category_id=?, updated_at=? WHERE id=?", (cats[slug], now, m["family_id"]))
            out["moved"] += 1

        for item in data["new"]:
            slug, key = item["category"], _key(item["name"], item["brand"])
            if key in masters:
                out["skipped"].append("new: " + item["name"])
                continue
            public_id = str(uuid.uuid5(uuid.NAMESPACE_URL, "60online/brand-completion/" + item["name"]))
            conn.execute(
                "INSERT INTO master_products (public_product_id, canonical_name_fa, brand, category, specifications_json, image_urls_json, status, provenance) "
                "VALUES (?,?,?,?,?,?,'active','real')",
                (public_id, item["name"], item["brand"], slug, json.dumps({"official_source": item["source"]}, ensure_ascii=False),
                 json.dumps([item["image"]] if item["image"] else [])))
            mid = conn.execute("SELECT id FROM master_products WHERE public_product_id=?", (public_id,)).fetchone()["id"]
            conn.execute(
                "INSERT INTO catalog_publications (master_product_id, slug, category_slug, currency, is_visible, is_purchasable, price_status, publication_reason, created_at, updated_at) "
                "VALUES (?,?,?,'IRR',1,0,'pending','owner brand completion 2026-12-26; price by inquiry',?,?)", (mid, "catalog-" + public_id, slug, now, now))
            _audit(conn, mid, {"kind": "new", "category": slug, "source": item["source"]}, now)
            masters[key] = [{"id": mid}]
            out["added"] += 1
        _audit(conn, "run", {"kind": "run", **out}, now)
        return out


def main() -> int:
    if os.environ.get("APP_ENV") not in ("staging", "production") and "--force" not in sys.argv:
        print("brand completion: skipped (only on the live site)")
        return 0
    result = load(make_backend(load_settings().database_url))
    print("brand completion:", json.dumps(result, ensure_ascii=False) if result else "already loaded")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
