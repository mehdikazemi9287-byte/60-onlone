"""Stitch 78 — customer product reviews: verified delivered purchase, moderation, public aggregate, abuse limits.

All users/orders here are synthetic test fixtures created in a throwaway SQLite database.
"""
from __future__ import annotations

from app.services import product_review_service as svc
from tests.base import AppTestCase

SLUG = "office-paper-a4-carton"
GOOD = {"rating": 4, "title": "خوب بود", "body": "کیفیت کاغذ خوب بود و سالم رسید."}


class ReviewTestBase(AppTestCase):
    def buy(self, deliver: bool = True, headers: dict | None = None, full_name: str | None = None):
        if headers is None:
            _, headers = self.new_customer()
        product = self.product(SLUG)
        self.set_stock(product["id"], 50)
        self.assertEqual(self.add_to_cart(headers, product["id"], 1).status_code, 201)
        r = self.checkout(headers)
        self.assertEqual(r.status_code, 201, r.get_json())
        order_number = r.get_json()["order"]["order_number"]
        with self.db.write_transaction() as conn:
            oid, uid = conn.execute("SELECT id, user_id FROM orders WHERE order_number=?", (order_number,)).fetchone()
            if deliver:
                conn.execute("UPDATE fulfillment_orders SET status='delivered', delivered_at=datetime('now') "
                             "WHERE order_id=?", (oid,))
            if full_name:
                conn.execute("UPDATE users SET full_name=? WHERE id=?", (full_name, uid))
        return headers, product, order_number

    def put(self, headers, product_id, data):
        return self.client.put(f"/api/v1/me/reviews/{product_id}", json=data, headers=headers)


class EligibilityTest(ReviewTestBase):
    def test_not_delivered_or_not_bought_cannot_review(self):
        headers, product, order_number = self.buy(deliver=False)
        r = self.put(headers, product["id"], GOOD)
        self.assertEqual(r.status_code, 403)
        self.assertEqual(r.get_json()["error"]["code"], "review_not_verified_purchase")
        state = self.client.get(f"/api/v1/me/reviews/{product['id']}", headers=headers).get_json()
        self.assertFalse(state["eligible"])
        self.assertEqual(self.client.get("/api/v1/me/reviews/reviewable", headers=headers).get_json()["items"], [])
        _, stranger = self.new_customer()
        self.assertEqual(self.put(stranger, product["id"], GOOD).status_code, 403)
        self.assertEqual(self.client.put(f"/api/v1/me/reviews/{product['id']}", json=GOOD).status_code, 401)

    def test_cancelled_order_is_not_eligible(self):
        headers, product, order_number = self.buy()
        with self.db.write_transaction() as conn:
            conn.execute("UPDATE orders SET status='cancelled' WHERE order_number=?", (order_number,))
        self.assertEqual(self.put(headers, product["id"], GOOD).status_code, 403)

    def test_delivered_line_can_review_once_and_edit_goes_back_to_pending(self):
        headers, product, order_number = self.buy()
        items = self.client.get(f"/api/v1/me/reviews/reviewable?order_number={order_number}",
                                headers=headers).get_json()["items"]
        self.assertEqual([i["product_id"] for i in items], [product["id"]])
        self.assertIsNone(items[0]["review"])
        r = self.put(headers, product["id"], GOOD)
        self.assertEqual(r.status_code, 201, r.get_json())
        review = r.get_json()["review"]
        self.assertEqual(review["status"], "pending")
        # identical resubmission: no change, no second row
        r2 = self.put(headers, product["id"], GOOD)
        self.assertEqual(r2.status_code, 200)
        self.assertFalse(r2.get_json()["changed"])
        # approve, then edit → pending again
        admin = self.admin_headers()
        m = self.client.post(f"/api/v1/admin/reviews/{review['id']}/moderate",
                             json={"decision": "approve", "edit_count": 0}, headers=admin)
        self.assertEqual(m.status_code, 200, m.get_json())
        self.assertEqual(m.get_json()["review"]["status"], "approved")
        r3 = self.put(headers, product["id"], {**GOOD, "rating": "۵"})
        self.assertEqual(r3.status_code, 200)
        self.assertEqual(r3.get_json()["review"]["status"], "pending")
        self.assertEqual(r3.get_json()["review"]["rating"], 5)
        with self.db.read_transaction() as conn:
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM product_reviews").fetchone()[0], 1)
            actions = [a for (a,) in conn.execute("SELECT action FROM audit_logs WHERE entity_type='product_review' ORDER BY id")]
        self.assertEqual(actions, ["product_review.submitted", "product_review.approved", "product_review.submitted"])


class PublicAndModerationTest(ReviewTestBase):
    def test_public_lists_only_approved_without_pii_and_aggregate(self):
        h1, product, _ = self.buy(full_name="مریم رضایی نیک")
        h2, _, _ = self.buy(full_name="علی 09121234567")
        h3, _, _ = self.buy(full_name="سارا احمدی")
        ids = [self.put(h, product["id"], {**GOOD, "rating": n}).get_json()["review"]["id"]
               for h, n in ((h1, 5), (h2, 4), (h3, 1))]
        empty = self.client.get(f"/api/v1/products/{SLUG}/reviews").get_json()
        self.assertEqual(empty["summary"], {"count": 0, "average": None, "average_x10": None,
                                            "histogram": {"1": 0, "2": 0, "3": 0, "4": 0, "5": 0}})
        self.assertEqual(empty["items"], [])
        admin = self.admin_headers()
        for rid in ids[:2]:
            self.assertEqual(self.client.post(f"/api/v1/admin/reviews/{rid}/moderate",
                                              json={"decision": "approve", "edit_count": 0}, headers=admin).status_code, 200)
        rej = self.client.post(f"/api/v1/admin/reviews/{ids[2]}/moderate",
                               json={"decision": "reject", "edit_count": 0}, headers=admin)
        self.assertEqual(rej.status_code, 422)  # reason required
        rej = self.client.post(f"/api/v1/admin/reviews/{ids[2]}/moderate",
                               json={"decision": "reject", "edit_count": 0, "reason": "نامرتبط با کالا"}, headers=admin)
        self.assertEqual(rej.get_json()["review"]["status"], "rejected")
        data = self.client.get(f"/api/v1/products/{SLUG}/reviews?page_size=1").get_json()
        self.assertEqual(data["summary"]["count"], 2)
        self.assertEqual(data["summary"]["average"], 4.5)
        self.assertEqual(data["summary"]["histogram"]["5"], 1)
        self.assertEqual(data["summary"]["histogram"]["1"], 0)
        self.assertEqual(data["pages"], 2)
        page2 = self.client.get(f"/api/v1/products/{SLUG}/reviews?page=2&page_size=1").get_json()
        authors = {data["items"][0]["author"], page2["items"][0]["author"]}
        self.assertEqual(authors, {"مریم ن.", "خریدار"})
        blob = str(data) + str(page2)
        for leak in ("09121234567", "user_id", "email", "رضایی", "order"):
            self.assertNotIn(leak, blob)
        # the customer sees their rejection reason
        mine = self.client.get("/api/v1/me/reviews", headers=h3).get_json()["items"]
        self.assertEqual(mine[0]["rejection_reason"], "نامرتبط با کالا")

    def test_admin_only_and_stale_version(self):
        h, product, _ = self.buy()
        rid = self.put(h, product["id"], GOOD).get_json()["review"]["id"]
        self.assertEqual(self.client.get("/api/v1/admin/reviews", headers=h).status_code, 403)
        self.assertEqual(self.client.post(f"/api/v1/admin/reviews/{rid}/moderate",
                                          json={"decision": "approve", "edit_count": 0}, headers=h).status_code, 403)
        self.put(h, product["id"], {**GOOD, "body": "متن ویرایش‌شده با جزئیات بیشتر"})
        admin = self.admin_headers()
        q = self.client.get("/api/v1/admin/reviews?status=pending", headers=admin).get_json()
        self.assertEqual(q["counts"]["pending"], 1)
        self.assertEqual(q["items"][0]["edit_count"], 1)
        stale = self.client.post(f"/api/v1/admin/reviews/{rid}/moderate",
                                 json={"decision": "approve", "edit_count": 0}, headers=admin)
        self.assertEqual(stale.status_code, 409)
        self.assertEqual(stale.get_json()["error"]["code"], "review_changed")

    def test_unknown_product_404_and_bad_paging(self):
        self.assertEqual(self.client.get("/api/v1/products/no-such-product-xyz/reviews").status_code, 404)
        self.assertEqual(self.client.get(f"/api/v1/products/{SLUG}/reviews?sort=evil").status_code, 422)
        self.assertEqual(self.client.get(f"/api/v1/products/{SLUG}/reviews?page_size=999").get_json()["page_size"], 50)


class AbuseLimitsTest(ReviewTestBase):
    def test_validation_and_normalisation(self):
        h, product, _ = self.buy()
        for bad in ({**GOOD, "rating": 6}, {**GOOD, "rating": 0}, {**GOOD, "rating": True},
                    {**GOOD, "body": "کوتاه"}, {**GOOD, "body": "ب" * 2001}, {**GOOD, "title": "ع" * 121},
                    {**GOOD, "body": "برای خرید ارزان‌تر به www.example.com بروید"},
                    {**GOOD, "body": "با من تماس بگیرید ۰۹۱۲ ۱۲۳ ۴۵۶۷ لطفاً"}):
            r = self.put(h, product["id"], bad)
            self.assertEqual(r.status_code, 422, bad)
        r = self.put(h, product["id"], {"rating": "٤", "title": "  عالي  ", "body": "كاغذ ٥٠٠ برگی   خوب بود"})
        self.assertEqual(r.status_code, 201, r.get_json())
        rv = r.get_json()["review"]
        self.assertEqual(rv["rating"], 4)
        self.assertEqual(rv["title"], "عالی")
        self.assertEqual(rv["body"], "کاغذ ۵۰۰ برگی خوب بود")  # digits normalised to Persian, not stripped

    def test_rate_limit_per_user(self):
        h, product, _ = self.buy()
        for i in range(svc.MAX_WRITES_PER_HOUR):
            self.assertIn(self.put(h, product["id"], {**GOOD, "body": f"نسخهٔ شمارهٔ {i} از متن نظر من"}).status_code,
                          (200, 201))
        r = self.put(h, product["id"], {**GOOD, "body": "یک ویرایش دیگر از متن نظر"})
        self.assertEqual(r.status_code, 429)
        self.assertEqual(r.get_json()["error"]["code"], "review_rate_limited")


class DisplayNameTest(AppTestCase):
    seed_data = False

    def test_display_name(self):
        self.assertEqual(svc.display_name("مریم رضایی"), "مریم ر.")
        self.assertEqual(svc.display_name("مریم"), "مریم")
        self.assertEqual(svc.display_name(""), "خریدار")
        self.assertEqual(svc.display_name("a@b.com"), "خریدار")
        self.assertEqual(svc.display_name("۰۹۱۲۱۲۳۴۵۶۷"), "خریدار")
