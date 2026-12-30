"""ساختگی — sale unit, pack size and shipping scope on offers, and the organization card (migration 0118)."""

from tests.base import AppTestCase

OFFERS = "/api/v1/supplier/marketplace/offers"


class OfferSupply(AppTestCase):
    def setUp(self):
        super().setUp()
        self.sup = self.create_test_supplier(province="یزد", city="یزد")
        made = self.create_test_product_with_offer(self.sup["supplier_id"], self.sup["location_id"])
        self.pid, self.offer = made["product_id"], made["offer_id"]
        _, self.buyer = self.new_customer()
        with self.db.write_transaction() as c:
            uid = c.execute("SELECT MAX(id) FROM users").fetchone()[0]
            self.org = c.execute("INSERT INTO organizations(legal_name,display_name,national_id,status) VALUES('ساختگی','ساختگی','77','active')").lastrowid
            level = c.execute("INSERT INTO buying_levels(name,min_qty) VALUES('ساختگی',10)").lastrowid
            c.execute("INSERT INTO buying_access(organization_id,level_id,enabled) VALUES(?,?,1)", (self.org, level))
            c.execute("INSERT INTO organization_memberships(user_id,organization_id,role) VALUES(?,?,'procurement_agent')", (uid, self.org))
            c.execute("INSERT INTO buying_prices(level_id,product_id,amount_minor) VALUES(?,?,5000)", (level, self.pid))
        self.body = {"pricing_mode": "fixed", "channel": "both", "selling_price_minor": 15_000_000, "stock_quantity": 50}

    def put(self, **extra):
        return self.client.put(f"{OFFERS}/{self.offer}", headers=self.sup["headers"], json={**self.body, **extra})

    def card(self, query=""):
        r = self.client.get(f"/api/v1/buying/{self.org}/products?{query}", headers=self.buyer)
        assert r.status_code == 200, r.get_json()
        return r.get_json()

    def order(self, qty):
        return self.client.post("/api/v1/buying/orders", headers={**self.buyer, "Idempotency-Key": f"offer-key-{qty}"},
                                json={"organization": self.org, "product": self.pid, "quantity": qty})

    def test_supplier_records_them_and_an_older_client_keeps_them(self):
        r = self.put(sale_unit="carton", units_per_pack=12, ship_scope="provinces", ship_provinces=["tehran"])
        assert r.status_code == 200, r.get_json()
        assert self.put().status_code == 200
        mine = self.client.get(OFFERS, headers=self.sup["headers"]).get_json()
        o = mine["items"][0]
        assert (o["sale_unit"], o["units_per_pack"], o["ship_scope"], o["ship_provinces"]) == ("carton", 12, "provinces", ["tehran"])
        assert len(mine["provinces"]) == 31
        for bad in ({"sale_unit": "box"}, {"units_per_pack": 0}, {"sale_unit": "piece", "units_per_pack": 2},
                    {"ship_scope": "provinces", "ship_provinces": []}, {"ship_scope": "provinces", "ship_provinces": ["x"]}):
            assert self.put(**bad).status_code == 422, bad

    def test_card_facts_pack_multiples_and_filters(self):
        plain = self.card()["items"][0]["supply"]
        assert plain["sale_unit"] is None and plain["ship_scope"] is None and plain["origin_province"] == "یزد"
        assert self.order(11).status_code == 200  # no unit recorded: nothing to check
        self.put(sale_unit="carton", units_per_pack=12, ship_scope="country")
        page = self.card()
        fact = page["items"][0]["supply"]
        assert (fact["sale_unit_fa"], fact["units_per_pack"], fact["documents_checked"]) == ("کارتن", 12, False)
        assert "phone" not in str(page) and page["credit"] is False
        assert self.order(13).status_code == 422
        done = self.order(24)
        assert done.status_code == 200, done.get_json()
        with self.db.read_transaction() as c:
            assert c.execute("SELECT amount_minor FROM buying_orders WHERE quantity=24").fetchone()[0] == page["items"][0]["tiers"][0]["amount_minor"]
        assert "یزد" in page["origins"] and "برند آزمایشی" in page["brands"]
        assert self.card("origin=یزد&brand=برند آزمایشی")["total"] == 1 and self.card("origin=تهران")["total"] == 0

    def test_two_suppliers_means_no_supplier_is_claimed(self):
        other = self.create_test_supplier()
        with self.db.write_transaction() as c:
            c.execute("INSERT INTO seller_offers(product_id,supplier_id,supplier_location_id,selling_price_minor,stock_quantity) VALUES(?,?,?,1,1)",
                      (self.pid, other["supplier_id"], other["location_id"]))
        assert self.card()["items"][0]["supply"] is None

    def test_public_product_api_never_shows_the_organization_price(self):
        slug = self.card()["items"][0]["slug"]
        for headers in ({}, self.new_customer()[1]):
            r = self.client.get("/api/v1/products/" + slug, headers=headers)
            assert "5000," not in r.get_data(as_text=True).replace("15000000,", "")
            assert self.client.get(f"/api/v1/buying/{self.org}/products", headers=headers).status_code == 403
