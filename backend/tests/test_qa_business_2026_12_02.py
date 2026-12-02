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
