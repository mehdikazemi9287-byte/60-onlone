from app.services import master_catalog_service as svc
from tests.base import AppTestCase


class AdminCatalogSearchTest(AppTestCase):
    def test_words_match_in_any_order_and_category_includes_subcategories(self):
        with self.db.write_transaction() as conn:
            mid = svc.create_master_product(conn, canonical_name_fa="سس خردل بطر دایره ای", brand="کاله‌تست", category="mobile")["id"]
            find = lambda **kw: [r["id"] for r in svc.search_master_products(conn, status="", page_size=100, **kw)["items"]]
            self.assertEqual(find(q="کاله‌تست خردل"), [mid])
            self.assertEqual(find(q="خردل مهرام"), [])
            conn.execute("UPDATE master_products SET category='mobile--sauce' WHERE id=?", (mid,))
            self.assertIn(mid, find(category="mobile"))
            self.assertIn(mid, find(category="mobile--sauce"))
            self.assertNotIn(mid, find(category="mob"))
