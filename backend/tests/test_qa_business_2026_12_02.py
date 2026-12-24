"""QA 2026-12-02 (business side) regressions."""
from tests.base import AppTestCase


class ConnectorListSchemaTest(AppTestCase):
    def test_connector_list_and_detail_do_not_500(self):
        for email, pw in [("admin@60online.ir", "Admin!2345"), ("supplier.tehran@60online.ir", "Sup!Tehran1")]:
            h = {"Authorization": f"Bearer {self.login(email, pw)}"}
            r = self.client.get("/api/v1/connectors", headers=h)
            self.assertEqual(r.status_code, 200, r.get_data(as_text=True)[:300])
            self.assertIsInstance(r.get_json()["data"], list)
        r = self.client.get("/api/v1/connectors/999999", headers=h)
        self.assertEqual(r.status_code, 404)


from tests.test_phase3_org_orders import Phase3Base  # noqa: E402


class OrgOrderShoppingModeTest(Phase3Base):
    def test_org_order_is_org_mode_not_in_employee_staff_or_personal_lists(self):
        pr_id, item = self._approved_pr(qty=1)
        r = self._convert(self._body(pr_id, item))
        self.assertEqual(r.status_code, 201, r.get_json())
        number = r.get_json()["order"]["order_number"]
        with self.db.read_transaction() as c:
            self.assertEqual(c.execute("SELECT shopping_mode FROM orders WHERE order_number=?", (number,)).fetchone()[0], "org")
        for mode in ("personal", "staff"):
            lst = self.client.get(f"/api/v1/orders?shopping_mode={mode}", headers=self.employee["headers"]).get_json()
            self.assertNotIn(number, [o["order_number"] for o in lst["items"]])
