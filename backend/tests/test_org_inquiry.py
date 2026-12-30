"""ساختگی — /org «استعلام قیمت» and «درخواست‌های من» (spec B2B-CARD-REQUEST-BOOTH, stage 1). Isolated SQLite only."""

from tests.test_org_portal import BASE, Portal as _Portal


class OrgInquiry(_Portal):
    def setUp(self):
        super().setUp()
        e = self.c.execute
        category = e("SELECT id FROM categories WHERE slug='synthetic'").fetchone()[0]
        for i, provenance in ((30, None), (31, None), (32, "test")):
            e(
                "INSERT INTO products(id,slug,sku,title_fa,category_id,base_price_minor) VALUES(?,?,?,'ساختگی بی‌قیمت',?,555)",
                (i, str(i), str(i), category),
            )
            if provenance:
                e("INSERT INTO master_products(id,public_product_id,canonical_name_fa,category) VALUES(?,?,'ساختگی','synthetic')", (i, str(i)))
                e("UPDATE products SET master_product_id=? WHERE id=?", (i, i))
                e("INSERT INTO test_catalog(master_product_id,kind,price_minor) VALUES(?,'good',1)", (i,))

    def ask(self, headers, lines=None, key="inquiry-key-1", oid=1, **extra):
        return self.client.post(
            f"{BASE}{oid}/inquiries",
            json={"lines": lines or [{"slug": "30", "quantity": 40}], **extra},
            headers={**headers, "Idempotency-Key": key},
        )

    def ids(self, show):
        return [p["id"] for p in self.check(f"1/products?show={show}&page=1", self.manager)["items"]]

    def test_unpriced_goods_are_listed_without_any_price(self):
        assert self.ids("inquiry") == [30, 31]
        assert self.check("1/products", self.manager)["total"] == 21
        every = self.check("1/products?show=all&page=2", self.manager)
        assert every["total"] == 23 and [p["id"] for p in every["items"]] == [21, 30, 31]
        assert every["items"][1]["tiers"] == [] and "555" not in str(every["items"][1])
        self.check("1/products?show=x", self.manager, 422)

    def test_inquiry_becomes_one_case_in_the_staff_queue(self):
        r = self.ask(self.employee, [{"slug": "30", "quantity": 40, "unit_price_minor": 1}, {"slug": "31", "quantity": 2}])
        assert r.status_code == 201, r.get_json()
        code = r.get_json()["tracking_code"]
        again = self.ask(self.employee, [{"slug": "30", "quantity": 40}, {"slug": "31", "quantity": 2}])
        assert again.status_code == 200 and again.get_json()["tracking_code"] == code
        assert self.ask(self.employee).status_code == 409  # same key, other goods
        lines = self.c.execute("SELECT price_kind,unit_price_minor FROM bulk_order_lines").fetchall()
        assert [tuple(l) for l in lines] == [("inquiry", None)] * 2
        admin = self.admin_headers()
        queue = self.client.get("/api/v1/admin/bulk-orders/queue", headers=admin).get_json()["items"]
        assert [q["ref"] for q in queue] == [code]
        priced = self.client.patch(f"/api/v1/admin/bulk-orders/{code}", headers=admin,
                                   json={"prices": [{"line_no": 1, "unit_price_minor": 900}]})
        assert priced.status_code == 200, priced.get_json()
        assert self.client.get(f"/api/v1/bulk-orders/{code}", headers=self.manager).status_code == 404

    def test_server_checks_membership_and_price_again(self):
        outsider = self.new_customer()[1]
        assert self.ask(outsider).status_code == 403
        assert self.ask(self.employee, oid=2).status_code == 403
        assert self.ask(self.employee, [{"slug": "1", "quantity": 5}]).status_code == 422  # has a price: order it
        assert self.ask(self.employee, [{"slug": "32", "quantity": 5}]).status_code == 422  # test good
        assert self.ask(self.employee, [{"title": "آزاد", "quantity": 5}]).status_code == 422
        self.check("1/inquiry-good/1", self.employee, 422)
        assert self.check("1/inquiry-good/30", self.employee) == {"slug": "30", "title_fa": "ساختگی بی‌قیمت"}
        assert self.c.execute("SELECT COUNT(*) FROM bulk_orders").fetchone()[0] == 0

    def test_my_requests_shows_both_kinds_and_only_mine(self):
        code = self.ask(self.employee).get_json()["tracking_code"]
        assert self.buy(self.employee, 3, "order-key-1").status_code == 200
        items = self.check("1/requests", self.employee)["items"]
        assert {(i["kind"], i["kind_fa"]) for i in items} == {("order", "درخواست خرید"), ("inquiry", "استعلام قیمت")}
        assert code in [i["ref"] for i in items]
        assert self.check("1/requests", self.manager)["items"] == []
        self.check("1/requests", self.new_customer()[1], 403)


# Only the fixtures are shared; the portal's own tests run in test_org_portal.
for _name in [n for n in dir(_Portal) if n.startswith("test_")]:
    setattr(OrgInquiry, _name, None)
del _Portal
