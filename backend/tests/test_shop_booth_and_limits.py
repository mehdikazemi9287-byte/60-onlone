"""Stitch 075 / 007 / 056 — booth page, followers, settlement request, and the role matrix that only narrows."""
import json

from tests.test_staff_desks import StaffAccountTests as _Staff
from tests import test_staff_desks as base


def _shop_class():
    return next(c for c in vars(base).values() if isinstance(c, type) and "shop" in vars(c))


class BoothTests(_shop_class()):
    def open_shop(self):
        sid, h = self.shop()
        self.assertEqual(self.client.post(f"/api/v1/admin/shop-applications/{sid}/review", headers=self.admin_headers(), json={"decision": "approve"}).status_code, 200)
        return sid, h

    def test_booth_shows_only_checked_licences_and_followers_hear_of_new_goods(self):
        sid, seller = self.open_shop()
        put = lambda p, b, m="put": getattr(self.client, m)("/api/v1/supplier/shop/" + p, headers=seller, json=b)
        self.assertEqual(put("booth", {"wholesale_terms": "از ۵۰ عدد، ۵ روز کاری", "delivery_terms": "ارسال از تهران"}).status_code, 200)
        lic = put("licences", {"title": "پروانهٔ کسب", "number": "12345"}, "post").get_json()["licences"][0]
        url = "/api/v1/shops/ghorfe-a/booth"
        seen = self.client.get(url).get_json()
        self.assertEqual((seen["wholesale_terms"], seen["licences"], seen["reviews"]["average"]), ("از ۵۰ عدد، ۵ روز کاری", [], None))
        self.assertEqual(self.client.post(f"/api/v1/admin/shop-applications/licences/{lic['id']}/decide", headers=seller, json={"decision": "approve"}).status_code, 403)
        self.assertEqual(self.client.post(f"/api/v1/admin/shop-applications/licences/{lic['id']}/decide", headers=self.admin_headers(), json={"decision": "approve"}).status_code, 200)
        self.assertEqual(self.client.get(url).get_json()["licences"], [{"title": "پروانهٔ کسب", "number": "12345"}])
        _, fan = self.new_customer()
        f = "/api/v1/me/shop-follows/ghorfe-a"
        self.assertEqual(self.client.put(f, headers=fan, json={"following": True}).get_json(), {"following": True, "followers": 1})
        self.assertEqual(self.client.put(f, headers=fan, json={"following": True}).get_json()["followers"], 1)
        r = self.client.post("/api/v1/supplier/products", headers=seller, json=self.body())
        pid = self.client.get("/api/v1/admin/seller-products", headers=self.admin_headers()).get_json()["items"][0]["id"]
        self.assertEqual(self.client.post(f"/api/v1/admin/seller-products/{pid}/decide", headers=self.admin_headers(), json={"action": "approve", "expected_version": 1}).status_code, 200, r.get_json())
        news = self.client.get("/api/v1/me/notifications", headers=fan).get_json()["items"]
        self.assertEqual([n["kind"] for n in news], ["shop_new_product"])
        self.assertEqual(self.client.put(f, headers=fan, json={"following": False}).get_json()["followers"], 0)

    def test_settlement_request_moves_no_money(self):
        sid, seller = self.open_shop()
        ask = lambda: self.client.post("/api/v1/supplier/settlement-requests", headers=seller, json={})
        self.assertEqual(ask().get_json()["error"]["code"], "sheba_required")
        with self.db.write_transaction() as c:
            c.execute("UPDATE suppliers SET sheba='IR820540102680020817909002', payout_hold=1 WHERE id=?", (sid,))
        self.assertEqual(ask().get_json()["error"]["code"], "payout_hold")
        with self.db.write_transaction() as c:
            c.execute("UPDATE suppliers SET payout_hold=0 WHERE id=?", (sid,))
        self.assertEqual(ask().get_json()["error"]["code"], "nothing_to_settle")
        from unittest.mock import patch
        with patch("app.services.seller_shop_service.balance", return_value={"ready_minor": 900000}):
            self.assertEqual(ask().status_code, 201)
            self.assertEqual(ask().get_json()["error"]["code"], "request_open")
            admin = self.admin_headers()
            item = self.client.get("/api/v1/admin/settlement-requests", headers=admin).get_json()["items"][0]
            self.assertEqual(item["amount_minor"], 900000)
            ans = lambda b: self.client.post(f"/api/v1/admin/settlement-requests/{item['id']}/answer", headers=admin, json=b)
            self.assertEqual(ans({"decision": "done"}).get_json()["error"]["code"], "no_completed_batch")
            self.assertEqual(ans({"decision": "declined", "answer": "مدارک ناقص است"}).get_json()["items"], [])
        self.assertEqual(self.client.get("/api/v1/supplier/settlement-requests", headers=seller).get_json()["items"][0]["answer"], "مدارک ناقص است")


class RoleMatrixTests(_Staff):
    def test_matrix_only_narrows_and_the_server_obeys_it(self):
        self.accept(self.invite().get_json()["token"])
        sara = {"Authorization": "Bearer " + self.sign_in("09121112233", "Sara!2345x").get_json()["access_token"]}
        admin, url = self.admin_headers(), "/api/v1/admin/staff/matrix"
        put = lambda area, level, role="uploader", h=admin: self.client.put(url, headers=h, json={"role": role, "area": area, "level": level, "reason": "آزمون"})
        cells = lambda: next(r for r in self.client.get(url, headers=admin).get_json()["roles"] if r["code"] == "uploader")["cells"]
        self.assertEqual(self.client.get(url, headers=sara).status_code, 403)
        self.assertEqual((cells()["media"]["standard"], "payouts" in cells()), ("full", False))
        self.assertEqual(put("payouts", "full").status_code, 422)  # never had it: the matrix cannot grant
        self.assertEqual(put("media", "view", role="observer").status_code, 422)
        media = lambda m: getattr(self.client, m)("/api/v1/admin/media", headers=sara, **({"json": {}} if m == "post" else {})).status_code
        self.assertEqual((media("get"), media("post")), (200, 422))
        self.assertEqual(put("media", "view").status_code, 200)
        self.assertEqual((media("get"), media("post")), (200, 403))
        self.assertEqual(put("media", "off").status_code, 200)
        self.assertEqual(media("get"), 403)
        self.assertIn("/admin/media", self.client.get("/api/v1/auth/me", headers=sara).get_json()["admin_access"]["closed_pages"])
        self.assertEqual(put("media", "full").status_code, 200)
        self.assertEqual((media("get"), cells()["media"]["level"]), (200, "full"))
        with self.db.read_transaction() as c:
            self.assertEqual(c.execute("SELECT COUNT(*) FROM audit_logs WHERE action='staff.role_limit_changed'").fetchone()[0], 3)
