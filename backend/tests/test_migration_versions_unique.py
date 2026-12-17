"""Regression (e2e-purchase, 2026-12-13): two files shared version 0097 (discount_codes + pack_category_images).

On a fresh SQLite DB the second 0097 crashed with UNIQUE(schema_migrations.version), and on a re-run it was
silently skipped (packs/categories.image_url never created). Every version must be unique, in both dirs,
and the PostgreSQL twins must carry the same version→name map.
"""
import collections
import sqlite3
import tempfile
import unittest
from pathlib import Path

from app.core.migrator import MIGRATIONS_DIR, MIGRATIONS_PG_DIR, discover


class MigrationVersionsUnique(unittest.TestCase):
    def test_versions_unique_in_each_dir(self):
        for d in (MIGRATIONS_DIR, MIGRATIONS_PG_DIR):
            counts = collections.Counter(v for v, _, _ in discover(d))
            dups = sorted(v for v, n in counts.items() if n > 1)
            self.assertEqual(dups, [], f"duplicate migration versions in {d.name}: {dups}")

    def test_pg_twins_match_sqlite_for_recent_versions(self):
        sq = {v: n for v, n, _ in discover(MIGRATIONS_DIR) if v >= "0090"}
        pg = {v: n for v, n, _ in discover(MIGRATIONS_PG_DIR) if v >= "0090"}
        self.assertEqual(sq, pg)

    def test_fresh_sqlite_upgrade_applies_pack_images_and_discount_codes(self):
        from app.core.db import make_backend
        from app.core.migrator import upgrade
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "fresh.db"
            db = make_backend(f"sqlite:///{path}")
            upgrade(db)
            c = sqlite3.connect(path)
            cols = lambda t: {r[1] for r in c.execute(f"PRAGMA table_info({t})")}
            self.assertIn("image_url", cols("packs"))
            self.assertIn("image_url", cols("categories"))
            self.assertIn("discount_code_id", cols("orders"))
            self.assertTrue(c.execute("SELECT 1 FROM sqlite_master WHERE name='discount_codes'").fetchone())


if __name__ == "__main__":
    unittest.main()
