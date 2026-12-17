"""sort=bestselling orders storefront results by real units sold (paid/fulfilling/delivered orders only)."""
from __future__ import annotations

import uuid
from unittest import mock

from tests.base import AppTestCase

LIST = "/api/v1/storefront/products?group=sku&page_size=48&sort=bestselling"


class StorefrontBestsellingTest(AppTestCase):
    def setUp(self):
        super().setUp()
        self.app.config["COMMERCE_TEST_MODE"] = True  # seeded catalogue is provenance='test'
        self.addCleanup(self.app.config.__setitem__, "COMMERCE_TEST_MODE", None)
        # Launch scope hides everything by default; lift it so the seeded catalogue is listable in this test.
        p = mock.patch("app.services.launch_policy.visible_product_ids", return_value=None)
        p.start()
        self.addCleanup(p.stop)
        sup, admin = self.create_test_supplier(), self.admin_headers()
        self.pids = []
        for _ in range(5):  # [TEST ONLY] reference products linked to test offers, as in test_product_management_e2e
            body = {"canonical_name_fa": "[TEST ONLY] bestseller " + uuid.uuid4().hex[:8], "brand": "[TEST ONLY] Brand",
                    "category": "mobile", "unit": "عدد", "package_quantity": None, "tax_category": "STANDARD",
                    "vat_applicable": False, "vat_rate_bps": 0, "manual_review": True, "direct_form": True,
                    "source_kind": "manual", "source_supplier_id": None, "source_reference": "[TEST ONLY] source",
                    "reason": "[TEST ONLY] create", "confirm_real_source": True, "creation_request_key": str(uuid.uuid4()),
                    "sku": "TEST-BS-" + uuid.uuid4().hex[:8], "identifiers": [], "media_ids": [], "status": "active",
                    "supply_channel": "both"}
            r = self.client.post("/api/v1/admin/catalog/products", json=body, headers=admin)
            self.assertEqual(r.status_code, 201, r.get_json())
            pid = self.create_test_product_with_offer(sup["supplier_id"], sup["location_id"])["product_id"]
            with self.db.write_transaction() as c:
                c.execute("UPDATE products SET master_product_id=? WHERE id=?", (r.get_json()["id"], pid))
            self.pids.append(pid)

    def _order(self, user_id: int, status: str, lines: list[tuple[int, int]]) -> None:
        # Synthetic test fixture (isolated test DB only): zero-value orders used purely to count units.
        with self.db.write_transaction() as conn:
            n = conn.execute("SELECT COUNT(*) FROM orders").fetchone()[0]
            oid = conn.execute(
                "INSERT INTO orders (order_number, user_id, status, subtotal_minor, total_minor, recipient_name,"
                " recipient_phone, shipping_province, shipping_city, shipping_line1)"
                " VALUES (?, ?, ?, 0, 0, 'TEST', '09120000000', 'TEST', 'TEST', 'TEST')",
                (f"TEST-BS-{n + 1}", user_id, status)).lastrowid
            for pid, qty in lines:
                conn.execute("INSERT INTO order_items (order_id, product_id, title_fa, sku, unit_price_minor, quantity,"
                             " line_total_minor) VALUES (?, ?, 'TEST', 'TEST', 0, ?, 0)", (oid, pid, qty))

    def _ids(self) -> tuple[list[int], dict]:
        r = self.client.get(LIST)
        self.assertEqual(r.status_code, 200, r.get_json())
        d = r.get_json()
        return [c["id"] for c in d["items"]], d

    def test_no_sales(self):
        ids, d = self._ids()
        self.assertEqual(d["items_with_sales"], 0)
        self.assertTrue(ids)
        self.assertNotIn("_sold", d["items"][0])

    def test_orders_by_real_sales_excluding_unpaid_and_cancelled(self):
        ids, _ = self._ids()
        self.assertTrue(set(self.pids) <= set(ids), (self.pids, ids))
        a, b, c, x = self.pids[0], self.pids[1], self.pids[2], self.pids[3]
        self.register(email="bestseller-test@example.com")
        with self.db.read_transaction() as conn:
            uid = conn.execute("SELECT id FROM users WHERE email='bestseller-test@example.com'").fetchone()[0]
        self._order(uid, "delivered", [(a, 5)])
        self._order(uid, "paid", [(b, 3), (a, 1)])
        self._order(uid, "fulfilling", [(c, 2)])
        # Not sales: unpaid, cancelled, refunded — must not lift x above anything.
        for st in ("pending", "cancelled", "refunded"):
            self._order(uid, st, [(x, 50)])
        ids2, d = self._ids()
        self.assertEqual(ids2[:3], [a, b, c])
        self.assertEqual(d["items_with_sales"], 3)
        self.assertNotIn(x, ids2[:3])
        self.assertEqual(sorted(ids2), sorted(ids))  # unsold items still listed, nothing dropped
        for item in d["items"]:
            self.assertFalse(any("sold" in k for k in item), item.keys())

    def test_invalid_sort_still_rejected(self):
        self.assertEqual(self.client.get("/api/v1/storefront/products?sort=bogus").status_code, 422)
