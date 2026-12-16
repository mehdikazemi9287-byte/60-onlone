"""Inquiry-only categories (INQUIRY_ONLY_CATEGORY_SLUGS, owner order 2026-12-13: mobile & digital = inquiry).

Synthetic test fixtures only (tests.base helpers + a labelled test category); never runtime business data.
"""
import os

from tests.base import AppTestCase
from app.services import inquiry_category_policy as inq


class InquirySlugParsingTest(AppTestCase):
    def tearDown(self):
        self.app.config.pop(inq.ENV_NAME, None)
        os.environ.pop(inq.ENV_NAME, None)
        super().tearDown()

    def test_default_off_custom_and_bad_tokens(self):
        with self.app.app_context():
            self.app.config.pop(inq.ENV_NAME, None)
            os.environ.pop(inq.ENV_NAME, None)
            self.assertEqual(inq.slugs(), inq.DEFAULT_SLUGS)
            self.assertIn("dept-digital", inq.slugs())
            self.app.config[inq.ENV_NAME] = "off"
            self.assertEqual(inq.slugs(), ())
            self.assertFalse(inq.active())
            self.app.config[inq.ENV_NAME] = " mobile , mobile,Bad!! "
            self.assertEqual(inq.slugs(), ("mobile",))
            # Nothing valid -> defaults (fail towards inquiry, never towards open sales).
            self.app.config[inq.ENV_NAME] = "x' OR 1=1 --"
            self.assertEqual(inq.slugs(), inq.DEFAULT_SLUGS)


class InquiryCategorySalesTest(AppTestCase):
    def setUp(self):
        super().setUp()
        self.app.config.pop(inq.ENV_NAME, None)  # defaults: dept-digital subtree
        self.token, self.headers = self.new_customer()
        sup = self.create_test_supplier()
        self.normal = self.create_test_product_with_offer(sup["supplier_id"], sup["location_id"])
        self.phone = self.create_test_product_with_offer(sup["supplier_id"], sup["location_id"])
        with self.db.write_transaction() as conn:
            dept = conn.execute("SELECT id FROM categories WHERE slug='dept-digital'").fetchone()
            if dept is None:
                conn.execute("INSERT INTO categories (slug, name_fa, parent_id, sort_order, level, seed_source) "
                             "VALUES ('dept-digital','کالای دیجیتال (تست)',NULL,90,'department','test')")
                dept = conn.execute("SELECT id FROM categories WHERE slug='dept-digital'").fetchone()
            conn.execute("INSERT INTO categories (slug, name_fa, parent_id, sort_order, level, seed_source) "
                         "VALUES ('test-inq-phones','گوشی (تست)',?,1,'category','test')", (dept["id"],))
            leaf = conn.execute("SELECT id FROM categories WHERE slug='test-inq-phones'").fetchone()["id"]
            conn.execute("UPDATE products SET category_id=? WHERE id=?", (leaf, self.phone["product_id"]))
            self.before = dict(conn.execute("SELECT selling_price_minor, status FROM seller_offers WHERE id=?",
                                            (self.phone["offer_id"],)).fetchone())

    def tearDown(self):
        self.app.config.pop(inq.ENV_NAME, None)
        super().tearDown()

    def _add(self, product_id):
        return self.client.post("/api/v1/cart/items", json={"product_id": product_id, "quantity": 1}, headers=self.headers)

    def test_cart_rejects_inquiry_product_with_persian_message(self):
        r = self._add(self.phone["product_id"])
        self.assertEqual(r.status_code, 409, r.get_json())
        err = r.get_json()["error"]
        self.assertEqual(err["code"], "inquiry_only")
        self.assertIn("این کالا استعلامی است", err["message"])
        self.assertEqual(self._add(self.normal["product_id"]).status_code, 201, "other categories still sell")

    def test_turning_off_restores_sales_and_db_is_untouched(self):
        self.assertEqual(self._add(self.phone["product_id"]).status_code, 409)
        row = self.db.query_one("SELECT selling_price_minor, status FROM seller_offers WHERE id=?", (self.phone["offer_id"],))
        self.assertEqual(dict(row), self.before)
        self.assertEqual(self.db.query_one("SELECT is_active FROM products WHERE id=?", (self.phone["product_id"],))["is_active"], 1)
        self.app.config[inq.ENV_NAME] = "off"
        self.assertEqual(self._add(self.phone["product_id"]).status_code, 201)

    def test_existing_cart_line_cannot_be_checked_out(self):
        self.app.config[inq.ENV_NAME] = "off"
        self.assertEqual(self._add(self.phone["product_id"]).status_code, 201)
        self.app.config.pop(inq.ENV_NAME, None)
        before = self.db.query_one("SELECT COUNT(*) n FROM orders")["n"]
        q = self.client.post("/api/v1/checkout/quote", headers=self.headers)
        self.assertEqual(q.status_code, 409)
        self.assertEqual(q.get_json()["error"]["code"], "inquiry_only")
        self.assertEqual(self.db.query_one("SELECT COUNT(*) n FROM orders")["n"], before)

    def test_storefront_hides_every_price(self):
        from app.services import storefront_service as store
        from app.services import price_entitlement as pe
        pid = self.phone["product_id"]
        with self.app.app_context(), self.db.read_transaction() as conn:
            self.assertEqual(store._availability(conn, pid), ("quote", None))
            self.assertEqual(store.availability_map(conn, [pid])[pid], ("quote", None))
            self.assertNotIn(pid, store.list_price_map(conn, [pid]))
            self.assertNotIn(pid, store.list_price_map(conn, [pid], include_wholesale=True))
            for viewer in (pe.PUBLIC, pe.PriceViewer(platform_staff=True)):
                for o in store.offers_for(conn, pid, viewer=viewer):
                    self.assertIsNone(o["price_minor"])
                    self.assertIsNone(o["list_price_minor"])
                    self.assertIsNone(o["price_incl_vat_minor"])
                    self.assertEqual(o["tiers"], {"retail": [], "organization": []})
                    self.assertTrue(o["inquiry_only"])
            sku = store.Sku(id=pid, slug="test-inq-phone", sku=None, title="گوشی تست", brand=None, variant_id=0,
                            family_id=None, family_slug=None, family_title="گوشی تست", category_id=None, label=None,
                            attributes={}, images=[], description="", specs={}, provenance="test", created="")
            card = store._card(conn, [sku], {})
            self.assertFalse(card["purchasable"])
            self.assertTrue(card["inquiry_only"])
            self.assertIsNone(card["price_minor"])
            self.assertIsNone(card["list_price_minor"])
            self.assertEqual(card["availability"], "quote")
            # The normal product is unaffected.
            self.assertFalse(inq.product_inquiry_only(conn, self.normal["product_id"]))
