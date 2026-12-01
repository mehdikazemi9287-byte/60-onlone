"""Stitch wave 3 logistics (2026-11-30): shipment documents, discrepancy reports (migration 0091), fleet analytics,
public quote `source` label and proforma buyer details. Synthetic test accounts/data only."""
from __future__ import annotations

import unittest
import uuid

from app.adapters.logistics import registry
from app.services import fulfillment_service as fs
from app.services import product_standards_service as pss
from tests.base import AppTestCase

BOX = {"length_mm": 400, "width_mm": 300, "height_mm": 200, "gross_weight_g": 2000}


class W3LogisticsTest(AppTestCase):
    def _shipment(self):
        sup = self.create_test_supplier(province="تهران", city="تهران")
        prod = self.create_test_product_with_offer(sup["supplier_id"], sup["location_id"])
        with self.db.write_transaction() as conn:
            pss.upsert_spec(conn, product_id=prod["product_id"], data=BOX)
        _, cust = self.new_customer()
        self.add_to_cart(cust, prod["product_id"], 3)
        r = self.checkout(cust, address={**self.DEFAULT_ADDRESS, "province": "اصفهان", "city": "اصفهان"})
        self.assertEqual(r.status_code, 201, r.get_json())
        with self.db.write_transaction() as conn:
            fo = conn.execute("SELECT * FROM fulfillment_orders WHERE supplier_id=? ORDER BY id DESC",
                              (sup["supplier_id"],)).fetchone()
            fs.supplier_accept(conn, fulfillment_order_id=fo["id"], supplier_id=sup["supplier_id"])
        s = self.client.post("/api/v1/supplier/shipments", headers=sup["headers"],
                             json={"fulfillment_order_id": int(fo["id"])})
        self.assertEqual(s.status_code, 201, s.get_json())
        return sup, s.get_json()["shipment"], cust

    def _staff(self, role: str):
        email, password, r = self.register(f"lg{uuid.uuid4().hex[:8]}@example.com")
        uid = r.get_json()["user"]["id"]
        with self.db.write_transaction() as conn:
            conn.execute("UPDATE users SET role='employee' WHERE id=?", (uid,))
            conn.execute("INSERT INTO staff_role_assignments (user_id, role, reason) VALUES (?,?, 'test')", (uid, role))
        return {"Authorization": f"Bearer {self.login(email, password)}"}

    def test_document_access_is_scoped(self):
        sup, s, cust = self._shipment()
        admin = self.admin_headers()
        r = self.client.get(f"/api/v1/admin/logistics/shipments/{s['id']}/document", headers=admin)
        self.assertEqual(r.status_code, 200, r.get_json())
        d = r.get_json()
        self.assertEqual(d["shipment"]["tracking_number"], s["tracking_number"])
        self.assertEqual(d["totals"]["units"], 3)
        self.assertEqual(d["totals"]["gross_weight_g"], 6000)      # real spec weight × quantity
        self.assertEqual(d["receiver"]["province"], "اصفهان")
        flat = str(d)
        for secret in ("cost_price", "cost_minor", "commission", "line_cost"):
            self.assertNotIn(secret, flat)
        own = self.client.get(f"/api/v1/supplier/shipments/{s['id']}/document", headers=sup["headers"])
        self.assertEqual(own.status_code, 200)
        other = self.create_test_supplier()
        self.assertEqual(self.client.get(f"/api/v1/supplier/shipments/{s['id']}/document",
                                         headers=other["headers"]).status_code, 404)
        self.assertEqual(self.client.get(f"/api/v1/admin/logistics/shipments/{s['id']}/document",
                                         headers=cust).status_code, 403)
        self.assertEqual(self.client.get(f"/api/v1/admin/logistics/shipments/{s['id']}/document",
                                         headers=self._staff("logistics")).status_code, 200)
        self.assertEqual(self.client.get(f"/api/v1/admin/logistics/shipments/{s['id']}/document",
                                         headers=self._staff("marketing")).status_code, 403)
        lst = self.client.get(f"/api/v1/admin/logistics/shipments?q={s['tracking_number']}", headers=admin)
        self.assertEqual([x["id"] for x in lst.get_json()["shipments"]], [s["id"]])
        self.assertEqual(self.client.get("/api/v1/admin/logistics/shipments?status=zz", headers=admin).status_code, 422)

    def test_discrepancy_report_idempotent_and_server_quantities(self):
        _, s, _ = self._shipment()
        admin = self.admin_headers()
        doc = self.client.get(f"/api/v1/admin/logistics/shipments/{s['id']}/document", headers=admin).get_json()
        item = doc["items"][0]
        body = {"note": "کسری هنگام تخلیه", "lines": [
            {"fo_item_id": item["fo_item_id"], "delivered_qty": "۲", "damaged_qty": 1, "reason": "shortage",
             "ordered_qty": 999}]}                                     # client ordered_qty is ignored
        url = f"/api/v1/admin/logistics/shipments/{s['id']}/discrepancies"
        self.assertEqual(self.client.post(url, headers=admin, json=body).status_code, 422)   # no Idempotency-Key
        key = uuid.uuid4().hex
        r = self.client.post(url, headers={**admin, "Idempotency-Key": key}, json=body)
        self.assertEqual(r.status_code, 201, r.get_json())
        rep = r.get_json()["report"]
        self.assertTrue(rep["report_number"].startswith("DIS-"))
        ln = rep["lines"][0]
        self.assertEqual((ln["ordered_qty"], ln["delivered_qty"], ln["shortage_qty"]), (3, 2, 1))
        self.assertEqual(rep["summary"]["loss_value_minor"], 2 * ln["unit_price_minor"])
        again = self.client.post(url, headers={**admin, "Idempotency-Key": key}, json=body)
        self.assertEqual((again.status_code, again.get_json()["report"]["id"]), (200, rep["id"]))
        changed = self.client.post(url, headers={**admin, "Idempotency-Key": key}, json={**body, "note": "x"})
        self.assertEqual((changed.status_code, changed.get_json()["error"]["code"]), (409, "idempotency_key_reused"))
        bad = self.client.post(url, headers={**admin, "Idempotency-Key": uuid.uuid4().hex},
                               json={"lines": [{"fo_item_id": 999999, "delivered_qty": 1, "reason": "shortage"}]})
        self.assertEqual(bad.get_json()["error"]["code"], "item_not_in_shipment")
        nr = self.client.post(url, headers={**admin, "Idempotency-Key": uuid.uuid4().hex},
                              json={"lines": [{"fo_item_id": item["fo_item_id"], "delivered_qty": 1, "reason": "none"}]})
        self.assertEqual(nr.get_json()["error"]["code"], "reason_required")
        res = self.client.post(f"/api/v1/admin/logistics/discrepancies/{rep['id']}/resolve", headers=admin,
                               json={"resolution": "ارسال جایگزین"})
        self.assertEqual(res.get_json()["report"]["status"], "resolved")
        self.assertEqual(self.client.post(f"/api/v1/admin/logistics/discrepancies/{rep['id']}/resolve", headers=admin,
                                          json={"resolution": "x"}).status_code, 409)
        lst = self.client.get("/api/v1/admin/logistics/discrepancies", headers=admin).get_json()["reports"]
        self.assertEqual(lst[0]["id"], rep["id"])
        with self.db.read_transaction() as conn:
            self.assertEqual(conn.execute("SELECT COUNT(*) c FROM audit_logs WHERE entity_type='logistics_discrepancy_report'")
                             .fetchone()["c"], 2)

    def test_analytics_from_real_rows(self):
        _, s, _ = self._shipment()
        admin = self.admin_headers()
        empty = self.client.get("/api/v1/admin/logistics/analytics?from=2000-01-01&to=2000-01-02", headers=admin).get_json()
        self.assertEqual(empty["totals"]["shipments"], 0)
        self.assertIsNone(empty["totals"]["on_time_rate_pct"])          # no data → null, never a made-up rate
        with self.db.write_transaction() as conn:
            carrier = s["provider_code"]
            inv = {}
            for k, v in registry.get_tracking_status_map(carrier).items():
                inv[v] = k if k != v else inv.get(v, k)
            h = registry.get_tracking_event_handler()
            h(conn, carrier, {"tracking_number": s["tracking_number"], "status": inv["picked_up"], "event_id": "p1"})
            h(conn, carrier, {"tracking_number": s["tracking_number"], "status": inv["delivered"], "event_id": "d1"})
        a = self.client.get("/api/v1/admin/logistics/analytics", headers=admin)
        self.assertEqual(a.status_code, 200, a.get_json())
        t = a.get_json()["totals"]
        self.assertEqual((t["shipments"], t["delivered"], t["delivered_on_time"], t["on_time_rate_pct"]), (1, 1, 1, 100.0))
        self.assertEqual(a.get_json()["by_status"]["delivered"], 1)
        self.assertEqual(self.client.get("/api/v1/admin/logistics/analytics?from=1405/09/01", headers=admin).status_code, 422)
        _, cust = self.new_customer()
        self.assertEqual(self.client.get("/api/v1/admin/logistics/analytics", headers=cust).status_code, 403)

    def test_public_quote_labels_source(self):
        r = self.client.post("/api/v1/shipping/quote", json={
            "origin": {"province": "تهران", "city": "تهران"}, "destination": {"province": "فارس", "city": "شیراز"},
            "parcels": [BOX]})
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertEqual(r.get_json()["selected"]["source"], "tariff")
        self.assertNotIn("cost_minor", r.get_json()["selected"])
        big = self.client.post("/api/v1/shipping/quote", json={
            "origin": {"province": "تهران", "city": "تهران"}, "destination": {"province": "فارس", "city": "شیراز"},
            "parcels": [{**BOX, "quantity": 10**9}]})
        self.assertEqual((big.status_code, big.get_json()["error"]["code"]), (422, "too_many_parcels"))

    def test_proforma_has_org_details_only_for_org(self):
        _, h = self.new_customer()
        p = self.product()
        self.set_stock(p["id"], 5)
        self.add_to_cart(h, p["id"], 1)
        pf = self.client.post("/api/v1/me/proformas", headers=h).get_json()
        self.assertIsNone(self.client.get(f"/api/v1/me/proformas/{pf['number']}", headers=h).get_json()["organization_details"])


if __name__ == "__main__":
    unittest.main()
