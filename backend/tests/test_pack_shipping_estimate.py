"""Audit item 7: shipping estimate for a published ready basket. Synthetic test data only."""
from __future__ import annotations

import uuid

from app.services import product_standards_service as pss
from tests.base import AppTestCase

BOX = {"length_mm": 300, "width_mm": 200, "height_mm": 100, "gross_weight_g": 1500}
DEST = {"province": "فارس", "city": "شیراز"}


class PackShippingEstimateTest(AppTestCase):
    def _pack(self, *, with_spec=True, status="published", extra_master=False):
        sup = self.create_test_supplier(province="تهران", city="تهران")
        prod = self.create_test_product_with_offer(sup["supplier_id"], sup["location_id"])
        slug = f"test-pack-{uuid.uuid4().hex[:8]}"
        with self.db.write_transaction() as conn:
            mid = conn.execute("INSERT INTO master_products (public_product_id, canonical_name_fa) VALUES (?,?)",
                               (f"mp-{slug}", "آجیل تست")).lastrowid
            conn.execute("UPDATE products SET master_product_id=? WHERE id=?", (mid, prod["product_id"]))
            if with_spec:
                pss.upsert_spec(conn, product_id=prod["product_id"], data=BOX)
            pid = conn.execute(
                "INSERT INTO packs (slug, title_fa, kind, audience, purpose_fa, status, provenance) "
                "VALUES (?, 'سبد تست', 'occasion', 'household', 'تست', ?, 'test')", (slug, status)).lastrowid
            conn.execute("INSERT INTO pack_items (pack_id, master_product_id, quantity) VALUES (?,?,2)", (pid, mid))
            if extra_master:
                m2 = conn.execute("INSERT INTO master_products (public_product_id, canonical_name_fa) VALUES (?,?)",
                                  (f"mp2-{slug}", "قلم بدون پیشنهاد")).lastrowid
                conn.execute("INSERT INTO pack_items (pack_id, master_product_id, quantity) VALUES (?,?,1)", (pid, m2))
        return slug

    def _post(self, slug, **body):
        return self.client.post(f"/api/v1/packs/{slug}/shipping-estimate", json={"destination": DEST, **body})

    def test_estimate_scales_with_basket_count_and_hides_cost(self):
        slug = self._pack()
        one, ten = self._post(slug, quantity=1), self._post(slug, quantity=10)
        self.assertEqual(one.status_code, 200, one.get_json())
        a, b = one.get_json(), ten.get_json()
        self.assertTrue(a["available"])
        self.assertEqual(a["label_fa"], "برآورد")
        self.assertNotIn("cost_minor", a["selected"])
        self.assertGreaterEqual(b["selected"]["price_minor"], a["selected"]["price_minor"])

    def test_missing_offer_is_reported_not_priced(self):
        slug = self._pack(extra_master=True)
        r = self._post(slug, quantity=1).get_json()
        self.assertFalse(r["available"])
        self.assertEqual(r["missing_items"], ["قلم بدون پیشنهاد"])
        self.assertNotIn("selected", r)

    def test_unpublished_pack_and_bad_quantity(self):
        slug = self._pack(status="draft")
        self.assertEqual(self._post(slug).status_code, 404)
        pub = self._pack()
        for q in (0, -1, True, "3", 501):
            r = self._post(pub, quantity=q)
            self.assertEqual((r.status_code, r.get_json()["error"]["code"]), (422, "invalid_quantity"), q)

    def test_missing_spec_is_a_clear_error(self):
        slug = self._pack(with_spec=False)
        r = self._post(slug, quantity=1)
        self.assertEqual((r.status_code, r.get_json()["error"]["code"]), (422, "logistics_spec_missing"))
