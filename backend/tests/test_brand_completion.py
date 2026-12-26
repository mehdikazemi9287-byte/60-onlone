"""One-time Golestan/Tabiat completion: exact match only, no invented price, old shelf recorded, never repeated."""
import json

from scripts import load_brand_completion as bc
from tests.base import AppTestCase

DATA = json.loads(bc.DATA.read_text(encoding="utf-8"))
SLUGS = sorted({i["category"] for i in DATA["new"] + DATA["move"]})


class BrandCompletionTests(AppTestCase):
    def setUp(self):
        super().setUp()
        now = "2026-01-01T00:00:00Z"
        with self.db.write_transaction() as c:
            have = {r["slug"] for r in c.execute("SELECT slug FROM categories")}
            self.missing = [s for s in SLUGS if s not in have]
            if "supermarket" not in have:
                c.execute("INSERT INTO categories (slug, name_fa) VALUES ('supermarket','[TEST ONLY]')")
            for i, name in ((9001, "چای سیلان ممتاز طبیعت"), (9002, "قند طبیعت"), (9003, "دمنوش نعناع گلستان")):
                c.execute("INSERT INTO master_products (id, public_product_id, canonical_name_fa, brand, category, status, provenance) VALUES (?,?,?,?,'supermarket','active','real')",
                          (i, f"t-{i}", name, name.split()[-1]))
                c.execute("INSERT INTO catalog_publications (master_product_id, slug, category_slug, publication_reason, created_at, updated_at) VALUES (?,?,'supermarket','t',?,?)", (i, f"t-{i}", now, now))

    def add_categories(self):
        with self.db.write_transaction() as c:
            for s in self.missing:
                c.execute("INSERT INTO categories (slug, name_fa) VALUES (?,'[TEST ONLY]')", (s,))

    def test_missing_shelf_writes_nothing(self):
        if not self.missing:
            self.skipTest("all shelves exist")
        self.assertEqual(bc.load(self.db)["missing"], self.missing)
        with self.db.read_transaction() as c:
            self.assertIsNone(c.execute("SELECT 1 FROM audit_logs WHERE action=?", (bc.ACTION,)).fetchone())

    def test_loads_once_and_records_old_shelf(self):
        self.add_categories()
        out = bc.load(self.db)
        self.assertEqual((out["moved"], out["added"]), (2, 35))  # 36 new minus the herbal tea that already exists
        self.assertIn("new: دمنوش نعناع گلستان", out["skipped"])
        with self.db.write_transaction() as c:
            row = c.execute("SELECT category_slug, verified_price_minor, is_purchasable FROM catalog_publications WHERE master_product_id=9001").fetchone()
            self.assertEqual(tuple(row), ("supermarket--tea", None, 0))
            old = json.loads(c.execute("SELECT metadata_json FROM audit_logs WHERE action=? AND entity_id='9001'", (bc.ACTION,)).fetchone()[0])
            self.assertEqual(old["from_publication"], "supermarket")
            new = c.execute("SELECT COUNT(*) FROM catalog_publications WHERE publication_reason LIKE 'owner brand completion%' AND verified_price_minor IS NULL AND price_status='pending'").fetchone()[0]
            self.assertEqual(new, 35)
            c.execute("UPDATE catalog_publications SET category_slug='supermarket' WHERE master_product_id=9001")
        self.assertIsNone(bc.load(self.db))  # an admin's later edit stays
        with self.db.read_transaction() as c:
            self.assertEqual(c.execute("SELECT category_slug FROM catalog_publications WHERE master_product_id=9001").fetchone()[0], "supermarket")

