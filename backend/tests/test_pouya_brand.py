"""Migration 0117: goods from the Pouya list get their brand and are found by it; other goods stay as they are."""
import uuid
from pathlib import Path

from tests.base import AppTestCase

SQL = (Path(__file__).resolve().parents[1] / "migrations" / "0117_pouya_brand.sql").read_text(encoding="utf-8")


class PouyaBrand(AppTestCase):
    def good(self, conn, name, issuer, brand=None):
        code = uuid.uuid4().hex[:8]
        mid = conn.execute("INSERT INTO master_products (public_product_id, canonical_name_fa, brand, status, provenance) "
                           "VALUES (?,?,?,'active','real')", (uuid.uuid4().hex, name, brand)).lastrowid
        conn.execute("INSERT INTO product_identifiers_legacy (master_product_id, identifier_type, identifier_value, issuer) "
                     "VALUES (?,'SUPPLIER_SKU',?,?)", (mid, code, issuer))
        slug = conn.execute("SELECT slug FROM categories ORDER BY id LIMIT 1").fetchone()[0]
        conn.execute("INSERT INTO catalog_publications (master_product_id, slug, category_slug, currency, is_visible, is_purchasable, "
                     "price_status, publication_reason, created_at, updated_at) VALUES (?,?,?,'IRR',1,0,'pending','test',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)", (mid, "pdf-" + code, slug))
        return mid

    def test_only_empty_pouya_brands_are_filled(self):
        with self.db.write_transaction() as c:
            a = self.good(c, "ران ممتاز گوساله آزمون", "پویا پروتئین")
            b = self.good(c, "کالای آریا آزمون", "آریا")
            k = self.good(c, "کالای با برند آزمون", "پویا پروتئین", brand="برند دستی")
        for _ in range(2):  # safe to run again
            with self.db.write_transaction() as c:
                c.execute(SQL)
        got = {i: self.db.query_one("SELECT brand FROM master_products WHERE id=?", (i,))["brand"] for i in (a, b, k)}
        self.assertEqual(got, {a: "پویا پروتئین", b: None, k: "برند دستی"})
        items = self.client.get("/api/v1/products?q=پویا پروتئین").get_json()["items"]
        self.assertEqual([i["title_fa"] for i in items], ["ران ممتاز گوساله آزمون"])
