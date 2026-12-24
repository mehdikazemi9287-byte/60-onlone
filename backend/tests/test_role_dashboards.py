"""Each staff team gets its own dashboard; the uploader prepares products and only the approver publishes them."""
from app.api.v1.admin_dashboard import METRIC_ROLES
from app.core.staff_access import STAFF_ROLES, roles_for_endpoint
from tests.test_p0_batch2_security import _Helpers

P = "/api/v1/admin/catalog/products"


class RoleDashboardTests(_Helpers):
    def dash(self, h):
        r = self.client.get("/api/v1/admin/dashboard?timezone=Asia/Tehran", headers=h)
        self.assertEqual(r.status_code, 200, r.get_json())
        return r.get_json()

    def product(self, name, live=False):
        with self.db.write_transaction() as c:
            c.execute("INSERT INTO categories(name_fa,slug,level) SELECT 'ساختگی','t-shelf','category' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE slug='t-shelf')")
            mid = c.execute("INSERT INTO master_products(public_product_id,canonical_name_fa,brand,category,status,provenance) "
                            "VALUES (?,?,'ساختگی','t-shelf','active','real')", ("t-" + name, name)).lastrowid
            if live:
                c.execute("INSERT INTO catalog_publications(master_product_id,slug,category_slug,currency,is_visible,is_purchasable,"
                          "price_status,publication_reason,created_at,updated_at) VALUES (?,?,'t-shelf','IRR',1,0,'pending','t','2026','2026')",
                          (mid, "t-" + name))
        return mid

    def test_each_role_receives_only_its_own_figures(self):
        self.assertEqual(set(self.dash(self.admin_headers())["metrics"]), set(METRIC_ROLES))
        for role in STAFF_ROLES:
            _, h = self.staff(role)
            d = self.dash(h)
            self.assertEqual(set(d["metrics"]), {k for k, who in METRIC_ROLES.items() if role in who or role == "observer" and not k.startswith("my_")}, role)
            self.assertTrue(d["metrics"], role)
            self.assertEqual(bool(d["amounts"]), role in ("finance", "accountant", "observer"), role)
            self.assertEqual(d["roles"], [role])

    def test_attention_is_scoped(self):
        self.product("بی‌عکس")
        kinds = lambda role: {x["kind"] for x in self.dash(self.staff(role)[1])["attention"]}
        self.assertIn("catalog_image", kinds("uploader"))
        self.assertEqual(kinds("finance") & {"catalog_image", "customer_request", "supplier", "ticket"}, set())

    def test_uploader_prepares_and_approver_publishes(self):
        _, up = self.staff("uploader")
        _, ap = self.staff("approver")
        hidden, live = self.product("پنهان"), self.product("زنده", live=True)
        body = {"visible": True, "reason": "آزمون"}
        self.assertEqual(self.client.post(f"{P}/{hidden}/visibility", headers=up, json=body).status_code, 403)
        self.assertEqual(self.client.post(f"{P}/{hidden}/visibility", headers=ap, json=body).status_code, 409)  # no image yet
        edit = lambda h, mid: self.client.patch(f"{P}/{mid}/editor", headers=h, json={
            "description_fa": "متن", "canonical_name_en": "", "country_of_origin": "", "specifications": {"رنگ": "آبی"}, "reason": "آزمون",
            "confirm_public_change": True,
            "expected_version": self.client.get(f"{P}/{mid}/editor", headers=h).get_json()["product"]["version"]})
        self.assertEqual(edit(up, hidden).status_code, 200)
        r = edit(up, live)
        self.assertEqual((r.status_code, r.get_json()["error"]["code"]), (403, "product_published"))
        self.assertEqual(edit(ap, live).status_code, 200)
        _, both = self.staff("uploader", "approver")
        self.assertEqual(edit(both, live).status_code, 200)

    def test_rules_for_the_two_catalogue_roles(self):
        may = lambda rule, m, role: role in roles_for_endpoint("/api/v1/admin" + rule, m)
        for rule, method, up, ap in (
            ("/catalog/products", "POST", True, False), ("/catalog/products", "GET", True, True),
            ("/catalog/import", "POST", False, False), ("/catalog/categories", "POST", False, False),
            ("/catalog/products/<int:mid>/identity", "PATCH", False, False), ("/catalog/products/<int:mid>/management", "PATCH", False, False),
            ("/catalog/source-products", "GET", False, False), ("/media", "POST", True, True),
            ("/media/<aid>/<action>", "POST", False, True), ("/media/<aid>/attach-to-product", "POST", True, True),
            ("/settlement-batches", "GET", False, False), ("/offers", "GET", False, False), ("/infra/prices", "POST", False, False),
        ):
            self.assertEqual((may(rule, method, "uploader"), may(rule, method, "approver")), (up, ap), (method, rule))

    def test_search_is_scoped_by_role(self):
        self.product("ماژیک آزمایشی")
        find = lambda h, q="ماژیک آزما": self.client.get("/api/v1/admin/search", query_string={"q": q}, headers=h)
        self.assertEqual([g["key"] for g in find(self.admin_headers()).get_json()["groups"]], ["products"])
        self.assertEqual([g["key"] for g in find(self.staff("uploader")[1]).get_json()["groups"]], ["products"])
        self.assertEqual(find(self.staff("finance")[1]).get_json()["groups"], [])
        self.assertEqual(find(self.admin_headers(), "م").status_code, 422)
        self.assertEqual(find(self.new_customer()[1]).status_code, 403)

    def test_new_roles_can_be_granted(self):
        uid, _, _ = self.user("employee")
        r = self.client.put(f"/api/v1/admin/staff/users/{uid}/roles", headers=self.admin_headers(), json={
            "roles": ["uploader"], "expected_roles": [], "reason": "بارگذار", "confirm_scope": True})
        self.assertEqual(r.get_json()["staff_roles"], ["uploader"])

    def test_added_teams_get_their_area_only(self):
        may = lambda role, rule, m="GET": role in roles_for_endpoint(rule if rule.startswith("/api") else "/api/v1/admin" + rule, m)
        for role, rule, method, ok in (
            ("accountant", "/settlement-batches", "POST", True), ("accountant", "/settlement-batches/<int:batch_id>/complete", "POST", False),
            ("accountant", "/order-refunds/<int:refund_id>/mark-paid", "POST", False), ("accountant", "/wallet/withdrawals/<int:withdrawal_id>/decide", "POST", False),
            ("finance", "/wallet/withdrawals/<int:withdrawal_id>/decide", "POST", True), ("tax", "/moadian/documents", "POST", True),
            ("tax", "/settlement-batches", "GET", False), ("tax", "/suppliers", "GET", False), ("sales", "/infra/buying-orders/<int:order_id>", "POST", True),
            ("sales", "/infra/prices", "POST", False), ("sales", "/infra/convert", "POST", False), ("sales", "/b2b/accounts", "POST", False),
            ("designer", "/content/pages/<int:pid>", "PUT", True), ("designer", "/content/pages/<int:pid>/publish", "POST", False),
            ("designer", "/media/<aid>/<action>", "POST", False), ("technical", "/api/v1/exceptions/<int:exception_id>/resolve", "POST", True),
            ("technical", "/orders", "GET", False), ("technical", "/customers", "GET", False), ("technical", "/partner-clients/<int:client_id>/keys", "POST", False),
            ("marketing", "/discount-codes", "POST", True), ("support", "/reviews/<int:review_id>/moderate", "POST", True),
            ("observer", "/orders", "GET", True), ("observer", "/staff", "GET", False), ("observer", "/settings", "GET", False),
            ("observer", "/affiliate-payouts/batches/<int:batch_id>/export.csv", "GET", False),
        ):
            self.assertEqual(may(role, rule, method), ok, (role, method, rule))
        for r in self.app.url_map.iter_rules():
            for m in r.methods - {"GET", "HEAD", "OPTIONS"}:
                self.assertNotIn("observer", roles_for_endpoint(r.rule, m), r.rule)

    def test_supplier_bank_details_are_for_finance(self):
        sheba = "IR120620000000302876866005"
        with self.db.write_transaction() as c:
            sid = c.execute("SELECT id FROM suppliers ORDER BY id LIMIT 1").fetchone()
            sid = sid[0] if sid else c.execute("INSERT INTO suppliers(legal_name,display_name,national_id,supplier_type,status) VALUES('س','س','1','distributor','active')").lastrowid
            c.execute("UPDATE suppliers SET sheba=? WHERE id=?", (sheba, sid))
        read = lambda h: self.client.get(f"/api/v1/admin/suppliers/{sid}", headers=h).get_json()["supplier"]["sheba"]
        self.assertEqual(read(self.admin_headers()), sheba)
        for role in ("finance", "accountant"):
            self.assertEqual(read(self.staff(role)[1]), sheba)
        for role in ("support", "logistics", "catalog", "observer"):
            h = self.staff(role)[1]
            self.assertEqual(read(h), "•••• 6005", role)
            for path in ("/api/v1/admin/suppliers", f"/api/v1/admin/suppliers/{sid}/profile"):
                self.assertNotIn(sheba, self.client.get(path, headers=h).get_data(as_text=True), (role, path))

    def test_conflicting_roles_are_reported(self):
        uid, _, _ = self.user("employee")
        r = self.client.put(f"/api/v1/admin/staff/users/{uid}/roles", headers=self.admin_headers(), json={
            "roles": ["catalog", "finance"], "expected_roles": [], "reason": "تیم کوچک", "confirm_scope": True})
        self.assertEqual(len(r.get_json()["warnings"]), 1)
        guide = self.client.get("/api/v1/admin/staff", headers=self.admin_headers()).get_json()["roles"]
        self.assertEqual(len(guide), 14)
        self.assertTrue(all(g["may"] and g["may_not"] for g in guide))
