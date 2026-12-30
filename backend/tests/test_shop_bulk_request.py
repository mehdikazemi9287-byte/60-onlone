"""ساختگی — «درخواست خرید عمده از این غرفه» and the booth's shipping range (migration 0119)."""

from tests.base import AppTestCase

URL = "/api/v1/bulk-orders"


class ShopBulkRequest(AppTestCase):
    def setUp(self):
        super().setUp()
        self.sup = self.create_test_supplier()
        self.offer = self.create_test_product_with_offer(self.sup["supplier_id"], self.sup["location_id"])["offer_id"]
        with self.db.write_transaction() as c:
            c.execute("UPDATE suppliers SET shop_slug='ghorfe-t', shop_title='غرفهٔ ساختگی', onboarding_stage='approved' WHERE id=?", (self.sup["supplier_id"],))
        _, self.buyer = self.new_customer()

    def post(self, shop, key):
        return self.client.post(URL, headers={**self.buyer, "Idempotency-Key": key}, json={
            "buyer_kind": "person", "occasion": "other", "shop": shop, "lines": [{"title": "کالای ساختگی", "quantity": 9}]})

    def test_case_names_the_booth_and_the_booth_never_learns_the_buyer(self):
        r = self.post("ghorfe-t", "shop-key-01")
        assert r.status_code == 201, r.get_json()
        case = r.get_json()["bulk_order"]
        assert case["shop"] == {"slug": "ghorfe-t", "title": "غرفهٔ ساختگی"}
        queue = self.client.get("/api/v1/admin/bulk-orders/queue", headers=self.admin_headers()).get_json()["items"]
        assert "غرفهٔ ساختگی" in queue[0]["title"]
        assert self.post("ghorfe-t", "shop-key-01").status_code == 200
        news = [n for n in self.client.get("/api/v1/me/notifications", headers=self.sup["headers"]).get_json()["items"] if n["kind"] == "shop_bulk_request"]
        assert len(news) == 1 and case["tracking_code"] not in str(news)
        assert self.client.get(f"{URL}/{case['tracking_code']}", headers=self.sup["headers"]).status_code == 404

    def test_unknown_or_closed_booth_is_refused(self):
        assert self.post("nope", "shop-key-02").status_code == 404
        with self.db.write_transaction() as c:
            c.execute("UPDATE suppliers SET onboarding_stage='submitted' WHERE id=?", (self.sup["supplier_id"],))
        assert self.post("ghorfe-t", "shop-key-03").status_code == 404

    def test_shipping_range_is_only_what_offers_record(self):
        seen = lambda: self.client.get("/api/v1/shops/ghorfe-t/booth").get_json()["shipping"]
        assert seen() is None
        with self.db.write_transaction() as c:
            c.execute("UPDATE seller_offers SET ship_scope='country' WHERE id=?", (self.offer,))
        assert seen() == {"country": True, "provinces": [], "all_goods": True}
