"""Stitch 085 / 018 — review tags, photos, anonymous name; preferred refund method and pickup time."""
import base64
import io
import os
from datetime import datetime, timedelta, timezone

from PIL import Image

from tests.test_w3_reviews import GOOD, SLUG, ReviewTestBase


def png(color):
    b = io.BytesIO()
    Image.new("RGB", (40, 30), color).save(b, "PNG")
    return base64.b64encode(b.getvalue()).decode()


class ReviewExtrasTest(ReviewTestBase):
    def setUp(self):
        super().setUp()
        self.app.config["MEDIA_ROOT"] = os.path.join(self.tmpdir, "media")
        self.headers, self.item, self.order = self.buy(full_name="مریم رضایی")
        self.admin = self.admin_headers()

    def public(self):
        return self.client.get(f"/api/v1/products/{SLUG}/reviews").get_json()["items"]

    def decide(self, review, decision, **kw):
        return self.client.post(f"/api/v1/admin/reviews/{review['id']}/moderate", headers=self.admin,
                                json={"decision": decision, "edit_count": review["edit_count"], **kw})

    def test_photo_is_public_only_while_the_review_is(self):
        r = self.put(self.headers, self.item["id"], {**GOOD, "tags": ["quality", "late"], "anonymous": True, "photos": [{"data_base64": png("red")}]})
        self.assertEqual(r.status_code, 201, r.get_json())
        rv = r.get_json()["review"]
        self.assertEqual(rv["tags_fa"], ["کیفیت خوب", "تأخیر در تحویل"])
        url = "/api/v1/media/" + rv["photos"][0]["id"]
        self.assertEqual(self.client.get(url).status_code, 404)
        self.assertEqual(self.decide(rv, "approve").status_code, 200)
        shown = self.public()[0]
        self.assertEqual((shown["author"], shown["photos"]), ("خریدار ناشناس", [url]))
        self.assertNotIn("مریم", str(self.public()))
        self.assertEqual(self.client.get(url).status_code, 200)
        # resubmitting the same content changes nothing; older clients that send no extras keep them
        same = self.put(self.headers, self.item["id"], {**GOOD, "photos": [{"id": rv["photos"][0]["id"]}]}).get_json()
        self.assertFalse(same["changed"])
        edited = self.put(self.headers, self.item["id"], {**GOOD, "body": "بعد از یک هفته هم راضی هستم."}).get_json()["review"]
        self.assertEqual((edited["status"], edited["anonymous"], len(edited["photos"])), ("pending", True, 1))
        self.assertEqual(self.client.get(url).status_code, 404)
        self.assertEqual(self.decide(edited, "reject", reason="تصویر نامرتبط").status_code, 200)
        self.assertEqual(self.client.get(url).status_code, 404)

    def test_invalid_extras_are_refused(self):
        for bad in ({"tags": ["free text"]}, {"anonymous": "yes"}, {"photos": [{"id": "someone-else"}]},
                    {"photos": [{"data_base64": png(c)} for c in ("red", "blue", "green", "black")]}, {"photos": [{"data_base64": "eA=="}]}):
            self.assertEqual(self.put(self.headers, self.item["id"], {**GOOD, **bad}).status_code, 422, bad)
        self.assertIsNone(self.client.get(f"/api/v1/me/reviews/{self.item['id']}", headers=self.headers).get_json()["review"])

    def test_return_preference(self):
        day = lambda n: (datetime.now(timezone(timedelta(hours=3, minutes=30))).date() + timedelta(days=n)).isoformat()
        url, body = f"/api/v1/orders/{self.order}/returns", {"reason": "اشتباه سفارش دادم", "items": [{"product_id": self.item["id"], "quantity": 1}]}
        send = lambda pref, key: self.client.post(url, json={**body, "preference": pref}, headers={**self.headers, "Idempotency-Key": key})
        for i, bad in enumerate(({"refund_method": "cash"}, {"pickup_date": day(0), "pickup_slot": "morning"}, {"pickup_date": day(2)}, {"pickup_date": day(30), "pickup_slot": "morning"})):
            self.assertEqual(send(bad, f"bad-key-{i}-0000000").status_code, 422, bad)
        good = {"refund_method": "wallet", "pickup_date": day(2), "pickup_slot": "evening"}
        r = send(good, "good-key-000000000")
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertEqual(self.client.get("/api/v1/admin/returns", headers=self.admin).get_json()["items"][0]["preference"], good)


class NotificationSettingsTest(ReviewTestBase):
    def test_only_optional_groups_can_be_muted(self):
        from app.services import commerce_ops_service as ops
        user, h = self.new_customer()
        put = lambda g, on: self.client.put("/api/v1/me/notification-settings", headers=h, json={"group": g, "enabled": on})
        self.assertEqual(put("orders", False).status_code, 422)
        self.assertEqual(put("stock", False).get_json()["groups"], {"requests": True, "benefits": True, "stock": False})
        with self.db.write_transaction() as c:
            uid = c.execute("SELECT MAX(id) FROM users").fetchone()[0]
            for kind in ("stock_available", "order_status", "request_quote"):
                ops.notify(c, uid, kind, kind)
        kinds = {i["kind"] for i in self.client.get("/api/v1/me/notifications", headers=h).get_json()["items"]}
        self.assertEqual(kinds, {"order_status", "request_quote"})
        self.assertTrue(put("stock", True).get_json()["groups"]["stock"])
