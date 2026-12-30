#!/usr/bin/env python3
"""Official brand pictures for real goods that have none, each file once (docs/catalog/OFFICIAL-IMAGES-2026-12-30-FA.md).

Exact name and brand only. A good that already has a picture, or matches more than one row, is left as it is; nothing is
replaced or removed. The picture stays on the brand's own site, like Tabiat and Easypick. Every change goes to audit_logs.
Runs at container start on the staging/production site only. Usage: python -m scripts.load_official_images [--force]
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
from app.services import test_catalog  # noqa: E402
from scripts.load_brand_completion import _audit, _key  # noqa: E402

DATA = Path(test_catalog.__file__).with_name("official_images_20261230.json")
RUNS = [("catalog.official_images_20261230", DATA)]


def load(db, data: dict, action: str) -> dict | None:
    now = datetime.now(timezone.utc).isoformat()
    with db.write_transaction() as conn:
        if conn.execute("SELECT 1 FROM audit_logs WHERE action=?", (action,)).fetchone():
            return None
        masters: dict[tuple, dict] = {}
        for r in conn.execute("""SELECT m.id, m.canonical_name_fa, m.brand, m.image_urls_json, p.title_fa FROM master_products m
                                 LEFT JOIN products p ON p.master_product_id=m.id AND p.is_active=1
                                 WHERE m.provenance='real' AND m.status='active'"""):
            for name in (r["canonical_name_fa"], r["title_fa"]):  # the shop shows the sale title when there is one
                if name:
                    masters.setdefault(_key(name, r["brand"]), {})[r["id"]] = dict(r)
        out = {"added": 0, "skipped": []}
        for item in data["items"]:
            rows = list(masters.get(_key(item["name"], item["brand"]), {}).values())
            if len(rows) != 1 or json.loads(rows[0]["image_urls_json"] or "[]"):
                out["skipped"].append(item["name"])
                continue
            conn.execute("UPDATE master_products SET image_urls_json=?, updated_at=? WHERE id=?", (json.dumps([item["image"]]), now, rows[0]["id"]))
            _audit(conn, action, rows[0]["id"], {"kind": "image", "image": item["image"], "source": item["source"]}, now)
            out["added"] += 1
        _audit(conn, action, "run", {"kind": "run", **out}, now)
        return out


def main() -> int:
    if os.environ.get("APP_ENV") not in ("staging", "production") and "--force" not in sys.argv:
        print("official images: skipped (only on the live site)")
        return 0
    db = make_backend(load_settings().database_url)
    for action, path in RUNS:
        result = load(db, json.loads(path.read_text(encoding="utf-8")), action)
        print(action + ":", json.dumps(result, ensure_ascii=False) if result else "already loaded")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
