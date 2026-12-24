"""محرمانگی قیمت و فعالیت خرید سازمانی (2026-11-29) — every public surface, five viewers.

All rows below are SYNTHETIC test fixtures (labelled «آزمون محرمانگی»), created only inside the isolated test DB.
The secret prices are distinctive numbers that occur nowhere else; every response body is searched for them
(net and VAT-inclusive, as JSON numbers and inside strings).

Viewers: (a) anonymous, (b) ordinary customer, (c) org A ``employee``, (d) purchasing member of ANOTHER org (B),
(e) purchasing member of org A. Rule (app/services/price_entitlement.py):
  wholesale prices → (d) and (e) only; org A contract price → (e) only; exact stock → (d)/(e) only.
Org activity: a synthetic org A order that reserves stock must not change any response seen by (a)–(c).
"""
from __future__ import annotations

import json
import os
import uuid
from unittest import mock

from app.services import consumer_rights_service as crs
from app.services import price_feed_service as feeds
from tests.test_phase6_catalog_schema import Phase6Base

RETAIL = 1_234_570          # public retail price of offer R (must stay public)
RETAIL_TIER = 1_111_130     # public retail quantity break on R
WHOLESALE = 987_650         # base price of the organization-only offer W
WHOLESALE_TIER = 911_170    # organization-channel (no org) tier on R
ORG_ONLY_PRODUCT = 765_430  # offer on a product whose supply channel is organization only
CONTRACT_A = 876_590        # contract tier for org A only
CONTRACT_B_RETAIL = 845_210  # contract tier for org B on the retail channel
STOCK_W = 37                # exact stock of W
ORG_RESERVE = 250           # stock an org A order reserves


class OrgPricePrivacyTest(Phase6Base):
    def setUp(self):
        super().setUp()
        self.org_a = self.create_organization(name="سازمان آزمون محرمانگی الف")["id"]
        self.org_b = self.create_organization(name="سازمان آزمون محرمانگی ب")["id"]
        self.a = self.master("supermarket--oil--liquid", name="روغن آزمون محرمانگی", brand="برند آزمون محرمانگی")
        self.b = self.master("supermarket--oil--liquid", name="روغن سازمانی آزمون محرمانگی", brand="برند آزمون محرمانگی")
        self.s1 = self.create_test_supplier()
        self.s2 = self.create_test_supplier()
        pa, pb = self.a["product_id"], self.b["product_id"]
        now = "datetime('now')"
        fresh = "strftime('%Y-%m-%dT%H:%M:%fZ','now')"
        with self.db.write_transaction() as conn:
            for s in (self.s1, self.s2):
                conn.execute("UPDATE suppliers SET provenance='real' WHERE id=?", (s["supplier_id"],))
            # s2 is a public official brand shop (shop page + brand page are public surfaces)
            self.shop_slug = f"privacy-{uuid.uuid4().hex[:6]}"
            conn.execute("UPDATE suppliers SET seller_kind='brand', shop_slug=?, shop_title='غرفهٔ آزمون محرمانگی', "
                         "onboarding_stage='approved' WHERE id=?", (self.shop_slug, self.s2["supplier_id"]))
            conn.execute("INSERT INTO brand_registrations (supplier_id, brand_name, trademark_number, document_url, status, "
                         "submitted_by_user_id) VALUES (?, 'برند آزمون محرمانگی', 'TEST-TM-1', 'https://x/doc', 'verified', ?)",
                         (self.s2["supplier_id"], self.s2["user_id"]))
            conn.execute("INSERT INTO direct_product_profiles (master_product_id, sku, source_kind, supply_channel) "
                         "VALUES (?, ?, 'manual', 'organization')", (self.b["master_id"], f"TEST-ORG-{uuid.uuid4().hex[:6]}"))

            def offer(pid, sup, price, channel, stock):
                return conn.execute(
                    f"""INSERT INTO seller_offers (product_id, supplier_id, supplier_location_id, selling_price_minor,
                           cost_price_minor, stock_quantity, status, min_order_quantity, lead_time_days, pricing_mode, channel,
                           provenance, last_price_confirmed_at, last_inventory_confirmed_at)
                       VALUES (?,?,?,?,?,?,'active',1,3,'fixed',?,'real',{now},{now})""",
                    (pid, sup["supplier_id"], sup["location_id"], price, price // 2, stock, channel)).lastrowid
            self.r = offer(pa, self.s1, RETAIL, "both", 500)
            self.w = offer(pa, self.s2, WHOLESALE, "organization", STOCK_W)
            self.ob = offer(pb, self.s2, ORG_ONLY_PRODUCT, "both", 40)
            for ch, org, lo, price in (("retail", None, 10, RETAIL_TIER), ("organization", None, 1, WHOLESALE_TIER),
                                       ("organization", self.org_a, 1, CONTRACT_A), ("retail", self.org_b, 1, CONTRACT_B_RETAIL)):
                conn.execute(f"INSERT INTO offer_price_tiers (offer_id, channel, organization_id, min_qty, max_qty, unit_price_minor,"
                             f" confirmed_at) VALUES (?,?,?,?,NULL,?,{fresh})", (self.r, ch, org, lo, price))
            self.slug_a = conn.execute("SELECT slug FROM products WHERE id=?", (pa,)).fetchone()[0]
            self.slug_b = conn.execute("SELECT slug FROM products WHERE id=?", (pb,)).fetchone()[0]
            self.vat = crs.standard_vat_bps(conn)
        _, self.customer = self.new_customer()
        admin_a, _ = self.make_org_admin(self.org_a)
        admin_b, _ = self.make_org_admin(self.org_b)
        self.employee_a = {"Authorization": self.add_employee(self.org_a, admin_a)["headers"]["Authorization"]}
        self.buyer_b = {"Authorization": self.add_employee(self.org_b, admin_b, role="procurement_agent")["headers"]["Authorization"]}
        self.buyer_a = {"Authorization": self.add_employee(self.org_a, admin_a, role="procurement_agent")["headers"]["Authorization"]}
        self.viewers = {"anonymous": {}, "customer": self.customer, "employee_a": self.employee_a,
                        "buyer_other_org": self.buyer_b, "buyer_a": self.buyer_a}

    # ── helpers ──
    def variants(self, *nets) -> set:
        out = set()
        for n in nets:
            out |= {n, crs.gross(n, self.vat), n // 10, crs.gross(n, self.vat) // 10}  # rial and toman
        return out

    def found(self, body, secrets: set) -> set:
        hits = set()

        def walk(v):
            if isinstance(v, bool):
                return
            if isinstance(v, int) and v in secrets:
                hits.add(v)
            elif isinstance(v, str):
                for s in secrets:
                    if str(s) in v.replace(",", "").replace("٬", ""):
                        hits.add(s)
            elif isinstance(v, dict):
                for x in v.values():
                    walk(x)
            elif isinstance(v, list):
                for x in v:
                    walk(x)
        walk(body)
        return hits

    def calls(self, headers: dict, org_param: int | None = None) -> dict:
        """Every audited public surface → JSON body (status recorded with it)."""
        out = {}
        gets = {
            "storefront.search": "/api/v1/storefront/products?q=" + "روغن",
            "storefront.search.price_asc": "/api/v1/storefront/products?q=روغن&sort=price_asc",
            "storefront.browse": "/api/v1/storefront/products?category=supermarket--oil--liquid",
            "storefront.product_a": f"/api/v1/storefront/products/{self.slug_a}",
            "storefront.product_b": f"/api/v1/storefront/products/{self.slug_b}",
            "storefront.buybox_a": f"/api/v1/storefront/products/{self.slug_a}/offers",
            "storefront.buybox_b": f"/api/v1/storefront/products/{self.slug_b}/offers",
            "storefront.buybox_a_q50": f"/api/v1/storefront/products/{self.slug_a}/offers?quantity=50",
            "storefront.brands": "/api/v1/storefront/brands", "storefront.taxonomy": "/api/v1/storefront/taxonomy",
            "storefront.packs": "/api/v1/storefront/packs",
            "catalog.products": "/api/v1/products?q=روغن", "catalog.product_a": f"/api/v1/products/{self.slug_a}",
            "catalog.offers_a": f"/api/v1/products/{self.slug_a}/offers",
            "catalog.offers_b": f"/api/v1/products/{self.slug_b}/offers",
            "catalog.categories": "/api/v1/categories",
            "vambi.search": "/api/v1/vambi/search?q=روغن", "vambi.search.price": "/api/v1/vambi/search?q=روغن&sort=price_asc",
            "shops.list": "/api/v1/shops", "shops.page": f"/api/v1/shops/{self.shop_slug}",
            "brands.list": "/api/v1/brands", "brands.page": f"/api/v1/brands/{self.s2['supplier_id']}",
            # added 2026-12-02 (QA suite): remaining anonymous catalog surfaces
            "catalog.selection": "/api/v1/catalog/selection?q=روغن", "storefront.pack_catalogs": "/api/v1/storefront/pack-catalogs",
            "storefront.sale_categories": "/api/v1/storefront/sale-categories",
            "catalog.product_a.reviews": f"/api/v1/products/{self.slug_a}/reviews",
        }
        if org_param is not None:
            gets["storefront.buybox_a_org"] = f"/api/v1/storefront/products/{self.slug_a}/offers?organization_id={org_param}"
        for name, url in gets.items():
            r = self.client.get(url, headers=headers)
            out[name] = (r.status_code, r.get_json())
        posts = {
            "cashier.quote_product": {"items": [{"product_id": self.a["product_id"], "quantity": 1}]},
            "cashier.quote_pinned_w": {"items": [{"offer_id": self.w, "quantity": 1}]},
            "cashier.quote_pinned_b": {"items": [{"offer_id": self.ob, "quantity": 1}]},
            "cashier.basket": {"items": [{"product_id": self.a["product_id"], "quantity": 2}, {"offer_id": self.w, "quantity": 1}]},
        }
        if org_param is not None:
            posts["cashier.quote_org"] = {"items": [{"product_id": self.a["product_id"], "quantity": 1}], "organization_id": org_param}
        for name, body in posts.items():
            path = "/api/v1/cashier/basket" if name == "cashier.basket" else "/api/v1/cashier/quote"
            r = self.client.post(path, json=body, headers=headers)
            out[name] = (r.status_code, r.get_json())
        r = self.client.post("/api/v1/storefront/pack-builder", json={"people": 2}, headers=headers)
        out["storefront.pack_builder"] = (r.status_code, r.get_json())
        return out

    @staticmethod
    def stable(body):
        """Drop wall-clock fields so two snapshots can be compared."""
        if isinstance(body, dict):
            return {k: OrgPricePrivacyTest.stable(v) for k, v in body.items() if k not in ("priced_at",)}
        if isinstance(body, (list, tuple)):  # calls() returns {name: (status, body)} — recurse into the tuple too
            return [OrgPricePrivacyTest.stable(v) for v in body]
        return body

    # ── tests ──
    def test_cart_tier_is_scoped_to_mode_and_membership(self):
        for headers, mode, price in ((self.buyer_a, "org", CONTRACT_A), (self.buyer_a, "personal", RETAIL),
                                     (self.buyer_b, "org", WHOLESALE_TIER)):
            h = {**headers, "X-Shopping-Mode": mode}
            response = self.add_to_cart(h, self.a["product_id"], 3)
            self.assertEqual(response.status_code, 201, response.get_json())
            cart = self.client.get("/api/v1/cart", headers=h).get_json()
            self.assertEqual(cart["items"][0]["unit_price_minor"], price)

    def test_public_retail_price_stays_public(self):
        body = self.client.get(f"/api/v1/storefront/products/{self.slug_a}").get_json()
        self.assertIn(RETAIL, self.found(body, {RETAIL}))
        self.assertIn(RETAIL_TIER, self.found(body, {RETAIL_TIER}))

    def test_no_wholesale_or_contract_value_reaches_unentitled_viewers(self):
        wholesale = self.variants(WHOLESALE, WHOLESALE_TIER, ORG_ONLY_PRODUCT, CONTRACT_B_RETAIL)
        contract_a = self.variants(CONTRACT_A)
        for who in ("anonymous", "customer", "employee_a", "buyer_other_org"):
            org = self.org_a if who in ("employee_a", "buyer_other_org") else None
            # org B's buyer may see wholesale and org B's own contract, never org A's contract
            secrets = contract_a if who == "buyer_other_org" else wholesale | contract_a
            for name, (status, body) in self.calls(self.viewers[who], org_param=org).items():
                self.assertEqual(self.found(body, secrets), set(), f"{who} {name} {status}: {json.dumps(body, ensure_ascii=False)[:600]}")

    def test_employee_and_other_org_cannot_borrow_org_a_pricing(self):
        for who in ("employee_a", "buyer_other_org", "customer"):
            r = self.client.get(f"/api/v1/storefront/products/{self.slug_a}/offers?organization_id={self.org_a}",
                                headers=self.viewers[who])
            box = r.get_json()
            self.assertEqual(box["channel"], "retail", who)  # silently the public buy box
            r = self.client.post("/api/v1/cashier/quote", headers=self.viewers[who],
                                 json={"items": [{"product_id": self.a["product_id"], "quantity": 1}], "organization_id": self.org_a})
            self.assertEqual((r.status_code, r.get_json()["error"]["code"]), (404, "organization_not_found"), who)

    def test_exact_stock_only_for_entitled(self):
        for who in ("anonymous", "customer", "employee_a"):
            body = self.client.get(f"/api/v1/storefront/products/{self.slug_a}", headers=self.viewers[who]).get_json()
            self.assertTrue(all(o["available"] is None for o in body["offers"]), who)
            self.assertNotIn(STOCK_W, [o.get("available") for o in body["offers"]])
        body = self.client.get(f"/api/v1/storefront/products/{self.slug_a}", headers=self.buyer_a).get_json()
        self.assertIn(STOCK_W, [o["available"] for o in body["offers"]])

    def test_hidden_offer_order_does_not_reveal_it_is_cheaper(self):
        for who in ("anonymous", "customer", "employee_a"):
            offers = self.client.get(f"/api/v1/storefront/products/{self.slug_a}", headers=self.viewers[who]).get_json()["offers"]
            self.assertEqual([o["offer_id"] for o in offers], [self.r, self.w], who)  # W is cheaper but listed last
            hidden = offers[1]
            self.assertTrue(hidden["price_hidden"])
            for k in ("price_minor", "price_incl_vat_minor", "list_price_minor", "list_price_at", "available",
                      "min_order_quantity", "max_order_quantity", "valid_until"):
                self.assertIsNone(hidden[k], (who, k))
            self.assertEqual(hidden["tiers"], {"retail": [], "organization": []})

    def test_entitled_purchasing_member_sees_what_it_should(self):
        a = self.client.get(f"/api/v1/storefront/products/{self.slug_a}", headers=self.buyer_a).get_json()
        got = self.found(a, self.variants(WHOLESALE, WHOLESALE_TIER, CONTRACT_A, CONTRACT_B_RETAIL))
        self.assertTrue({WHOLESALE, WHOLESALE_TIER, CONTRACT_A} <= got, got)
        self.assertNotIn(CONTRACT_B_RETAIL, got)  # another organization's contract stays hidden even from a buyer
        b = self.client.get(f"/api/v1/storefront/products/{self.slug_a}", headers=self.buyer_b).get_json()
        got_b = self.found(b, self.variants(WHOLESALE, WHOLESALE_TIER, CONTRACT_A, CONTRACT_B_RETAIL))
        self.assertTrue({WHOLESALE, WHOLESALE_TIER, CONTRACT_B_RETAIL} <= got_b, got_b)
        self.assertNotIn(CONTRACT_A, got_b)
        box = self.client.get(f"/api/v1/storefront/products/{self.slug_a}/offers?organization_id={self.org_a}",
                              headers=self.buyer_a).get_json()
        self.assertEqual(box["channel"], "organization")
        self.assertEqual(box["winner"]["unit_price_minor"], CONTRACT_A)
        card = self.client.get(f"/api/v1/storefront/products?q=روغن سازمانی", headers=self.buyer_a).get_json()
        self.assertIn(ORG_ONLY_PRODUCT, self.found(card, {ORG_ONLY_PRODUCT}))  # list price on the card for B2B

    def test_owning_supplier_and_platform_staff_see_wholesale(self):
        for headers in (self.s2["headers"], self.admin_headers()):
            body = self.client.get(f"/api/v1/storefront/products/{self.slug_a}", headers=headers).get_json()
            self.assertIn(WHOLESALE, self.found(body, {WHOLESALE}))
            self.assertNotIn(CONTRACT_A, self.found(body, {CONTRACT_A}))  # contract: that organization only

    def test_org_order_activity_is_invisible_to_unentitled(self):
        before = {who: self.stable(self.calls(self.viewers[who])) for who in ("anonymous", "customer", "employee_a")}
        with self.db.write_transaction() as conn:  # synthetic org A order reserving stock on both offers of A
            oid = conn.execute(
                """INSERT INTO orders (order_number, user_id, organization_id, subtotal_minor, total_minor, recipient_name,
                       recipient_phone, shipping_province, shipping_city, shipping_line1)
                   VALUES ('TEST-PRIV-ORG-1', (SELECT user_id FROM organization_memberships WHERE organization_id=? LIMIT 1),
                           ?, ?, ?, 'گیرندهٔ آزمون', '09120000000', 'تهران', 'تهران', 'نشانی آزمون')""",
                (self.org_a, self.org_a, CONTRACT_A * ORG_RESERVE, CONTRACT_A * ORG_RESERVE)).lastrowid
            conn.execute("INSERT INTO order_items (order_id, product_id, title_fa, sku, unit_price_minor, quantity, line_total_minor) "
                         "VALUES (?,?,'روغن آزمون محرمانگی','TEST',?,?,?)",
                         (oid, self.a["product_id"], CONTRACT_A, ORG_RESERVE, CONTRACT_A * ORG_RESERVE))
            conn.execute("UPDATE seller_offers SET stock_reserved=stock_reserved+? WHERE id=?", (ORG_RESERVE, self.r))
            conn.execute("UPDATE seller_offers SET stock_reserved=stock_reserved+5 WHERE id=?", (self.w,))
        for who, snap in before.items():
            after = self.stable(self.calls(self.viewers[who]))
            for name in snap:
                self.assertEqual(snap[name], after[name], f"{who} {name} changed after an organization order")
            raw = json.dumps(after, ensure_ascii=False)
            for marker in ("TEST-PRIV-ORG-1", "سازمان آزمون محرمانگی الف"):
                self.assertNotIn(marker, raw, who)

    def test_outside_feeds_exclude_wholesale(self):
        secrets = self.variants(WHOLESALE, WHOLESALE_TIER, ORG_ONLY_PRODUCT, CONTRACT_A, CONTRACT_B_RETAIL)
        with mock.patch.dict(os.environ, {"TOROB_PRICE_UNIT": "rial"}), self.db.read_transaction() as conn:
            torob = feeds.torob_products(conn, {"page": 1}, base_url="https://example.test")
            basalam = feeds.basalam_export(conn, self.s2["supplier_id"], base_url="https://example.test")
        self.assertEqual(self.found(torob, secrets), set())
        self.assertNotIn(str(self.b["product_id"]), [p["page_unique"] for p in torob["products"]])  # org-only item
        self.assertEqual(self.found(basalam, secrets), set())
        self.assertEqual(basalam["count"], 0)  # both of s2's offers are organization-channel

    def test_vambi_entitlement_context_for_employee_has_no_price_tiers(self):
        from app.services import vambi_feed_service as feed
        with self.db.read_transaction() as conn:
            uid = conn.execute("SELECT user_id FROM organization_memberships WHERE organization_id=? AND role='employee'",
                               (self.org_a,)).fetchone()[0]
            ctx = feed.pricing_context(conn, uid)
        self.assertEqual((ctx["tiers"], ctx["org_ids"], ctx["wholesale_eligible"], ctx["member_org_ids"]),
                         (["public"], [], False, [self.org_a]))
        self.assertEqual(ctx["memberships"][0]["price_tiers"], [])

    def test_privacy_holds_with_live_admin_launch_scope(self):
        """Merge 2026-11-30: the live admin launch scope (/admin/launch, launch_policy) switches the storefront to
        separate code paths (availability_map / list_price_map / product). Wholesale and contract values must still
        not reach unentitled viewers there, and the entitled buyer must still see them."""
        r = self.client.put("/api/v1/admin/launch-policy", headers=self.admin_headers(), json={
            "expected_version": 0, "confirmed": True,
            "policy": {"enabled": True, "category_slugs": ["supermarket--oil--liquid"],
                       "supplier_ids": [self.s1["supplier_id"], self.s2["supplier_id"]]}})
        self.assertEqual(r.status_code, 200, r.get_json())
        from app.services import launch_policy
        with self.db.read_transaction() as conn:
            self.assertIsNotNone(launch_policy.category_ids(conn))
        wholesale = self.variants(WHOLESALE, WHOLESALE_TIER, ORG_ONLY_PRODUCT, CONTRACT_B_RETAIL)
        contract_a = self.variants(CONTRACT_A)
        for who in ("anonymous", "customer", "employee_a", "buyer_other_org"):
            org = self.org_a if who in ("employee_a", "buyer_other_org") else None
            secrets = contract_a if who == "buyer_other_org" else wholesale | contract_a
            for name, (status, body) in self.calls(self.viewers[who], org_param=org).items():
                self.assertEqual(self.found(body, secrets), set(), f"launch scope: {who} {name} {status}: {json.dumps(body, ensure_ascii=False)[:600]}")
        body = self.client.get(f"/api/v1/storefront/products/{self.slug_a}").get_json()
        self.assertIn(RETAIL, self.found(body, {RETAIL}))
