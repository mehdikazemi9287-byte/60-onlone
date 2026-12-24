"""LAUNCH V1 category lock (SALE_CATEGORY_ALLOWLIST): only allowed category subtrees can be sold.

Synthetic test fixtures only (created by tests.base helpers); never runtime business data.
"""
import os

from tests.base import AppTestCase
from app.services import sale_category_policy as scp

NUTS = "supermarket--dried-nuts"


class AllowlistParsingTest(AppTestCase):
    def tearDown(self):
        self.app.config.pop(scp.ENV_NAME, None)
        os.environ.pop(scp.ENV_NAME, None)
        super().tearDown()

    def _set(self, value):
        self.app.config[scp.ENV_NAME] = value

    def test_unset_and_empty_mean_no_lock(self):
        with self.app.app_context():
            self.app.config.pop(scp.ENV_NAME, None)
            self.assertIsNone(scp.allowlist())
            self._set("  ")
            self.assertIsNone(scp.allowlist())
            self.assertEqual(scp.sql_condition("p.id"), "")

    def test_valid_slugs(self):
        with self.app.app_context():
            self._set(f" {NUTS} , {NUTS},office ")
            self.assertEqual(scp.allowlist(), (NUTS, "office"))

    def test_bad_token_is_fail_closed(self):
        with self.app.app_context():
            for bad in (f"{NUTS},", "Nuts", "x' OR 1=1 --", f"{NUTS};drop"):
                self._set(bad)
                self.assertEqual(scp.allowlist(), (), bad)
                self.assertTrue(scp.misconfigured())
                self.assertEqual(scp.sql_condition("p.id"), " AND 1=0")


class AllowlistSalesTest(AppTestCase):
    def setUp(self):
        super().setUp()
        self.token, self.headers = self.new_customer()
        sup = self.create_test_supplier()
        self.other = self.create_test_product_with_offer(sup["supplier_id"], sup["location_id"])
        self.nut = self.create_test_product_with_offer(sup["supplier_id"], sup["location_id"])
        with self.db.write_transaction() as conn:
            leaf = conn.execute("SELECT id FROM categories WHERE slug=?", (NUTS + "--nuts",)).fetchone()
            self.assertIsNotNone(leaf, "taxonomy seed 0065 must provide the nuts leaf")
            conn.execute("UPDATE products SET category_id=? WHERE id=?", (leaf["id"], self.nut["product_id"]))

    def tearDown(self):
        self.app.config.pop(scp.ENV_NAME, None)
        super().tearDown()

    def _add(self, product_id):
        return self.client.post("/api/v1/cart/items", json={"product_id": product_id, "quantity": 1}, headers=self.headers)

    def test_no_lock_keeps_previous_behaviour(self):
        self.assertEqual(self._add(self.other["product_id"]).status_code, 201, "baseline: harness product sellable")

    def test_inside_list_sells_outside_is_rejected(self):
        self.app.config[scp.ENV_NAME] = NUTS
        ok = self._add(self.nut["product_id"])
        self.assertIn(ok.status_code, (200, 201), ok.get_json())
        r = self._add(self.other["product_id"])
        self.assertEqual(r.status_code, 409)
        self.assertEqual(r.get_json()["error"]["code"], "category_not_on_sale")

    def test_misconfigured_list_sells_nothing(self):
        self.app.config[scp.ENV_NAME] = "Nuts!!"
        for pid in (self.nut["product_id"], self.other["product_id"]):
            r = self._add(pid)
            self.assertEqual(r.status_code, 409)
            self.assertEqual(r.get_json()["error"]["code"], "category_not_on_sale")

    def test_unknown_slug_sells_nothing(self):
        self.app.config[scp.ENV_NAME] = "no-such-category"
        self.assertEqual(self._add(self.nut["product_id"]).status_code, 409)

    def test_existing_cart_line_outside_list_cannot_be_checked_out(self):
        self.assertEqual(self._add(self.other["product_id"]).status_code, 201)
        self.app.config[scp.ENV_NAME] = NUTS
        before = self.db.query_one("SELECT COUNT(*) n FROM orders")["n"]
        q = self.client.post("/api/v1/checkout/quote", headers=self.headers)
        self.assertEqual(q.status_code, 409)
        self.assertEqual(q.get_json()["error"]["code"], "category_not_on_sale")
        self.assertEqual(self.db.query_one("SELECT COUNT(*) n FROM orders")["n"], before)

    def test_no_data_is_deleted_or_deactivated(self):
        self.app.config[scp.ENV_NAME] = NUTS
        self._add(self.other["product_id"])
        row = self.db.query_one("SELECT is_active FROM products WHERE id=?", (self.other["product_id"],))
        self.assertEqual(row["is_active"], 1)
        offer = self.db.query_one("SELECT status FROM seller_offers WHERE id=?", (self.other["offer_id"],))
        self.assertEqual(offer["status"], "active")

    def test_public_sale_categories_endpoint(self):
        r = self.client.get("/api/v1/storefront/sale-categories").get_json()
        self.assertFalse(r["active"])
        self.app.config[scp.ENV_NAME] = NUTS
        r = self.client.get("/api/v1/storefront/sale-categories").get_json()
        self.assertTrue(r["active"])
        self.assertFalse(r["misconfigured"])
        self.assertEqual(r["slugs"], [NUTS])
        self.assertEqual(r["categories"][0]["name_fa"], "خشکبار و آجیل")
        leaf = self.db.query_one("SELECT id FROM categories WHERE slug=?", (NUTS + "--dried-fruit",))["id"]
        self.assertIn(leaf, r["category_ids"], "descendants are included")

    def test_storefront_marks_locked_products_coming_soon(self):
        from app.services import storefront_service as store
        self.app.config[scp.ENV_NAME] = NUTS
        with self.app.app_context(), self.db.read_transaction() as conn:
            self.assertEqual(store._availability(conn, self.other["product_id"])[0], "coming_soon")
            self.assertNotEqual(store._availability(conn, self.nut["product_id"])[0], "coming_soon")
            m = store.availability_map(conn, [self.other["product_id"], self.nut["product_id"]])
            self.assertEqual(m[self.other["product_id"]][0], "coming_soon")
            self.assertNotEqual(m[self.nut["product_id"]][0], "coming_soon")
