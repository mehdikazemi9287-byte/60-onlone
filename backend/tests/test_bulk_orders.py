"""«سفارش عمده و مراسم» (migration 0094): pricing classification, case file, idempotency, privacy, staff queue.

Isolated synthetic SQLite DB per test (tests/base.py). Product slugs come from the test seed; free-text titles and
prices below are labelled test fixtures and never touch runtime business data."""
from tests.base import AppTestCase

URL = "/api/v1/bulk-orders"
SLUG = "office-paper-a4-carton"


class BulkOrderTests(AppTestCase):
    def setUp(self):
        super().setUp()
        _, self.headers = self.new_customer()
        self.body = {
            "buyer_kind": "group", "group_name": "هیئت آزمایشی", "occasion": "iftar", "city": "تهران",
            "lines": [
                {"slug": SLUG, "quantity": 3, "substitution": "exact"},
                {"title": "خرمای مضافتی (نمونه‌ی آزمایشی)", "quantity": 50, "unit": "کیلو", "brand_preference": "بم"},
            ],
        }

    def post(self, body=None, key="bulk-key-0001", headers=None):
        return self.client.post(URL, json=body or self.body,
                                headers={**(headers or self.headers), "Idempotency-Key": key})

    def test_meta_is_public(self):
        r = self.client.get(URL + "/meta")
        self.assertEqual(r.status_code, 200)
        self.assertIn("iftar", {o["code"] for o in r.get_json()["occasions"]})

    def test_requires_login(self):
        self.assertEqual(self.client.post(URL, json=self.body).status_code, 401)

    def test_preview_classifies_and_never_invents_total(self):
        r = self.client.post(URL + "/preview", json=self.body, headers=self.headers)
        self.assertEqual(r.status_code, 200, r.get_json())
        body = r.get_json()
        free = body["lines"][1]
        self.assertEqual(free["price_kind"], "inquiry")
        self.assertIsNone(free["unit_price_minor"])
        self.assertFalse(body["summary"]["all_priced"])
        self.assertIsNone(body["summary"]["total_minor"])  # a partial case never shows a total
        cat = body["lines"][0]
        if cat["price_kind"] != "inquiry":
            self.assertEqual(cat["line_total_minor"], cat["unit_price_minor"] * 3)
            self.assertEqual(body["summary"]["priced_subtotal_minor"], cat["line_total_minor"])
        self.assertEqual(self.db.query_one("SELECT COUNT(*) n FROM bulk_orders")["n"], 0)  # preview writes nothing

    def test_client_cannot_send_prices(self):
        body = {**self.body, "lines": [{**self.body["lines"][1], "unit_price_minor": 1}]}
        line = self.client.post(URL + "/preview", json=body, headers=self.headers).get_json()["lines"][0]
        self.assertIsNone(line["unit_price_minor"])

    def test_create_replay_conflict_and_ownership(self):
        first = self.post()
        self.assertEqual(first.status_code, 201, first.get_json())
        code = first.get_json()["bulk_order"]["tracking_code"]
        self.assertTrue(code.startswith("BK-"))
        self.assertEqual(self.post().status_code, 200)  # same key, same body → same case
        self.assertEqual(self.db.query_one("SELECT COUNT(*) n FROM bulk_orders")["n"], 1)
        self.assertEqual(self.post({**self.body, "note": "تغییر"}).status_code, 409)
        _, other = self.new_customer()
        self.assertEqual(self.client.get(f"{URL}/{code}", headers=other).status_code, 404)
        self.assertEqual(self.client.get(f"{URL}/{code}", headers=self.headers).status_code, 200)
        mine = self.client.get(URL, headers=self.headers).get_json()["items"]
        self.assertEqual([m["tracking_code"] for m in mine], [code])

    def test_validation(self):
        bad = [
            {**self.body, "occasion": "party"},
            {**self.body, "buyer_kind": "group", "group_name": None},
            {**self.body, "buyer_kind": "person", "organization_id": 1},
            {**self.body, "lines": []},
            {**self.body, "lines": [{"slug": SLUG, "quantity": 0}]},
            {**self.body, "lines": [{"slug": SLUG, "quantity": True}]},
            {**self.body, "lines": [{"slug": SLUG, "quantity": 1}, {"slug": SLUG, "quantity": 2}]},
            {**self.body, "lines": [{"title": "x", "quantity": 1}]},
            {**self.body, "lines": [{"title": "برنج", "quantity": 1, "substitution": "whatever"}]},
            {**self.body, "need_date": "2000-01-01"},
        ]
        for i, b in enumerate(bad):
            self.assertEqual(self.post(b, key=f"bulk-bad-{i:04d}").status_code, 422, b)
        self.assertEqual(self.post({**self.body, "lines": [{"slug": "missing", "quantity": 1}]}).status_code, 404)

    def test_org_price_needs_purchasing_role(self):
        body = {**self.body, "buyer_kind": "organization", "organization_id": 999999, "group_name": None}
        self.assertEqual(self.client.post(URL + "/preview", json=body, headers=self.headers).status_code, 404)

    def test_staff_queue_pricing_and_transitions(self):
        code = self.post().get_json()["bulk_order"]["tracking_code"]
        admin = self.admin_headers()
        self.assertEqual(self.client.get(URL + "/queue", headers=self.headers).status_code, 404)
        self.assertEqual(self.client.get("/api/v1/admin/bulk-orders/queue", headers=self.headers).status_code, 403)
        q = self.client.get("/api/v1/admin/bulk-orders/queue", headers=admin).get_json()["items"]
        self.assertIn(code, [i["ref"] for i in q if i["source"] == "bulk"])
        u = f"/api/v1/admin/bulk-orders/{code}"
        # Cannot announce a quote while a line is unpriced.
        self.assertEqual(self.client.patch(u, json={"status": "quoted"}, headers=admin).status_code, 409)
        lines = self.client.get(u, headers=admin).get_json()["bulk_order"]["lines"]
        prices = [{"line_no": l["line_no"], "unit_price_minor": 12_345} for l in lines if l["unit_price_minor"] is None]
        r = self.client.patch(u, json={"prices": prices, "status": "quoted", "message": "قیمت آزمایشی"}, headers=admin)
        self.assertEqual(r.status_code, 200, r.get_json())
        case = r.get_json()["bulk_order"]
        self.assertEqual(case["status"], "quoted")
        self.assertTrue(case["summary"]["all_priced"])
        self.assertEqual(case["summary"]["total_minor"], sum(l["line_total_minor"] for l in case["lines"]))
        buy_box = [l for l in case["lines"] if l["price_source"] == "buy_box"]
        if buy_box:  # a real offer price is never overwritten by hand
            r = self.client.patch(u, json={"prices": [{"line_no": buy_box[0]["line_no"], "unit_price_minor": 1}]},
                                  headers=admin)
            self.assertEqual(r.status_code, 409)
        self.assertEqual(self.client.patch(u, json={"status": "submitted"}, headers=admin).status_code, 409)
        self.assertEqual(self.client.patch(u, json={"status": "accepted"}, headers=admin).status_code, 200)
        self.assertEqual(self.client.patch(u, json={"status": "closed"}, headers=admin).status_code, 200)
        self.assertEqual(self.client.patch(u, json={"message": "بعد از بستن"}, headers=admin).status_code, 409)
        mine = self.client.get(f"{URL}/{code}", headers=self.headers).get_json()["bulk_order"]
        self.assertNotIn("customer", mine)  # staff-only fields stay hidden from the customer
        self.assertGreaterEqual(len(mine["events"]), 4)


class BulkOrderPricingTests(AppTestCase):
    """A synthetic product with one fresh offer and a quantity tier (labelled test fixtures)."""

    def setUp(self):
        import datetime as dt
        import uuid
        super().setUp()
        _, self.headers = self.new_customer()
        stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
        with self.db.write_transaction() as conn:
            cat = conn.execute("SELECT id FROM categories ORDER BY id LIMIT 1").fetchone()[0]
            self.slug = f"bulk-test-{uuid.uuid4().hex[:6]}"
            pid = conn.execute("INSERT INTO products (slug, sku, title_fa, category_id, base_price_minor) "
                               "VALUES (?,?,?,?,1)", (self.slug, self.slug, "کالای آزمایشی عمده", cat)).lastrowid
            sid = conn.execute("INSERT INTO suppliers (legal_name, display_name, national_id, status, seller_kind, "
                               "health_status) VALUES ('فروشنده‌ی آزمایشی','غرفه‌ی آزمایشی',?, 'active','shop','good')",
                               (uuid.uuid4().hex[:11],)).lastrowid
            loc = conn.execute("INSERT INTO supplier_locations (supplier_id, province, city, status) "
                               "VALUES (?, 'تهران', 'تهران', 'active')", (sid,)).lastrowid
            oid = conn.execute("INSERT INTO seller_offers (product_id, supplier_id, supplier_location_id, "
                               "selling_price_minor, stock_quantity, last_price_confirmed_at, "
                               "last_inventory_confirmed_at) VALUES (?,?,?,?,?,?,?)",
                               (pid, sid, loc, 100_000, 10_000, stamp, stamp)).lastrowid
            conn.execute("INSERT INTO offer_price_tiers (offer_id, channel, min_qty, unit_price_minor, confirmed_at) "
                         "VALUES (?, 'retail', 50, 90_000, ?)".replace("90_000", "90000"),
                         (oid, dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")))

    def case(self, qty):
        body = {"buyer_kind": "person", "occasion": "walimah", "lines": [{"slug": self.slug, "quantity": qty}]}
        r = self.client.post(URL, json=body, headers={**self.headers, "Idempotency-Key": f"bulk-kind-{qty:04}"})
        self.assertEqual(r.status_code, 201, r.get_json())
        code = r.get_json()["bulk_order"]["tracking_code"]
        return self.client.get(f"/api/v1/admin/bulk-orders/{code}", headers=self.admin_headers()).get_json()["bulk_order"]

    def test_priced_then_tiered(self):
        small = self.case(2)
        line = small["lines"][0]
        self.assertEqual((line["price_kind"], line["unit_price_minor"]), ("priced", 100_000))
        self.assertTrue(small["summary"]["all_priced"])
        self.assertEqual(small["summary"]["total_minor"], 200_000)
        big = self.case(60)["lines"][0]
        self.assertEqual((big["price_kind"], big["unit_price_minor"], big["line_total_minor"]),
                         ("tiered", 90_000, 5_400_000))

    def test_person_sees_no_price_until_staff_announce_it(self):
        body = {"buyer_kind": "person", "occasion": "walimah", "lines": [{"slug": self.slug, "quantity": 2}]}
        seen = self.client.post(URL + "/preview", json=body, headers=self.headers).get_json()
        self.assertEqual((seen["lines"][0]["price_kind"], seen["lines"][0]["unit_price_minor"], seen["summary"]["priced_subtotal_minor"]), ("inquiry", None, 0))
        code = self.case(2)["tracking_code"]
        mine = lambda: self.client.get(f"{URL}/{code}", headers=self.headers).get_json()["bulk_order"]
        before = mine()
        self.assertTrue(before["prices_withheld"])
        self.assertNotIn("100000", str(before))
        r = self.client.patch(f"/api/v1/admin/bulk-orders/{code}", json={"status": "quoted"}, headers=self.admin_headers())
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertEqual(mine()["summary"]["total_minor"], 200_000)

    def test_snapshot_kept_and_not_overwritable(self):
        body = {"buyer_kind": "person", "occasion": "walimah", "lines": [{"slug": self.slug, "quantity": 2}]}
        r = self.client.post(URL, json=body, headers={**self.headers, "Idempotency-Key": "bulk-price-0001"})
        self.assertEqual(r.status_code, 201, r.get_json())
        case = r.get_json()["bulk_order"]
        u = f"/api/v1/admin/bulk-orders/{case['tracking_code']}"
        self.assertEqual(self.client.get(u, headers=self.admin_headers()).get_json()["bulk_order"]["summary"]["total_minor"], 200_000)
        r = self.client.patch(u, json={"prices": [{"line_no": 1, "unit_price_minor": 1}]}, headers=self.admin_headers())
        self.assertEqual(r.status_code, 409)
