"""Stitch wave 3 «orgcat»: staff group orders (0089) and seasonal pack catalogs (0090).

Isolated synthetic SQLite DB per test (tests/base.py); every name/price below is a labelled test fixture."""
import json
import uuid

from tests.base import AppTestCase


class OrgcatBase(AppTestCase):
    def make_pack(self, slug: str, *, status: str = "published", occasion: str | None = "yalda", n: int = 3,
                  price_minor: int = 1_000_000) -> int:
        if not hasattr(self, "_sup"):
            self._sup = self.create_test_supplier()
        mids = []
        for i in range(n):
            prod = self.create_test_product_with_offer(self._sup["supplier_id"], self._sup["location_id"],
                                                       price_minor=price_minor + i * 1000, stock=500)
            with self.db.write_transaction() as conn:
                mid = conn.execute("INSERT INTO master_products (public_product_id, canonical_name_fa, image_urls_json, provenance) "
                                   "VALUES (?,?,?,'real')", (f"T-{uuid.uuid4().hex[:10]}", f"کالای آزمایشی {slug} {i}",
                                                             json.dumps([f"/test-images/{slug}-{i}.jpg"]))).lastrowid
                conn.execute("UPDATE products SET master_product_id=? WHERE id=?", (mid, prod["product_id"]))
                conn.execute("UPDATE seller_offers SET last_price_confirmed_at=datetime('now'), "
                             "last_inventory_confirmed_at=datetime('now') WHERE id=?", (prod["offer_id"],))
            mids.append(mid)
        with self.db.write_transaction() as conn:
            pid = conn.execute("INSERT INTO packs (slug, title_fa, kind, audience, purpose_fa, status, provenance, occasion) "
                               "VALUES (?,?, 'occasion', 'household', 'آزمون', ?, 'real', ?)",
                               (slug, f"پک آزمایشی {slug}", status, occasion)).lastrowid
            for i, mid in enumerate(mids):
                conn.execute("INSERT INTO pack_items (pack_id, master_product_id, quantity, required, sort_order) VALUES (?,?,1,1,?)",
                             (pid, mid, i))
        return pid

    def open_program(self, org_id: int, admin_headers: dict, slugs: list[str]) -> None:
        r = self.client.post(f"/api/v1/orgs/{org_id}/benefits", headers=admin_headers,
                             json={"title": "برنامهٔ آزمایشی", "mode": "pack_choice" if len(slugs) > 1 else "fixed_pack",
                                   "pack_slugs": slugs})
        self.assertEqual(r.status_code, 200, r.get_json())
        pid = r.get_json()["program"]["id"]
        r = self.client.post(f"/api/v1/orgs/{org_id}/benefits/{pid}/status", headers=admin_headers, json={"status": "open"})
        self.assertEqual(r.status_code, 200, r.get_json())


class StaffGroupOrderTests(OrgcatBase):
    def setUp(self):
        super().setUp()
        self.p1, self.p2 = self.make_pack("yalda-a"), self.make_pack("yalda-b")
        self.p3 = self.make_pack("not-in-program")
        self.org = self.create_organization()
        self.admin_h, _ = self.make_org_admin(self.org["id"])
        self.open_program(self.org["id"], self.admin_h, ["yalda-a", "yalda-b"])
        self.alice = self.add_employee(self.org["id"], self.admin_h)
        self.bob = self.add_employee(self.org["id"], self.admin_h)

    def h(self, member):
        return {"Authorization": member["headers"]["Authorization"]}

    def create(self, member, **extra):
        r = self.client.post("/api/v1/me/group-orders", headers=self.h(member), json={"title": "خرید یلدای واحد", **extra})
        self.assertEqual(r.status_code, 200, r.get_json())
        return r.get_json()["group"]

    def test_full_flow_create_join_add_lock_move_to_own_staff_cart(self):
        g = self.create(self.alice)
        self.assertTrue(g["is_organizer"])
        self.assertEqual({p["slug"] for p in g["allowed_packs"]}, {"yalda-a", "yalda-b"})  # never the pack outside the program
        code = g["invite_code"]
        r = self.client.post("/api/v1/me/group-orders/join", headers=self.h(self.bob), json={"code": code.lower()})
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertEqual(len(r.get_json()["group"]["members"]), 2)
        self.assertEqual(self.client.put(f"/api/v1/me/group-orders/{g['id']}/items", headers=self.h(self.alice),
                                         json={"pack_slug": "yalda-a", "quantity": 2}).status_code, 200)
        r = self.client.put(f"/api/v1/me/group-orders/{g['id']}/items", headers=self.h(self.bob),
                            json={"pack_slug": "yalda-a", "quantity": "۱"})  # Persian digits are normalised
        self.assertEqual(r.status_code, 200, r.get_json())
        merged = r.get_json()["group"]["merged"]
        self.assertEqual(merged["units"], 3)
        self.assertEqual(merged["items"][0]["quantity"], 3)
        # a pack outside the organization's programs is refused
        r = self.client.put(f"/api/v1/me/group-orders/{g['id']}/items", headers=self.h(self.bob),
                            json={"pack_slug": "not-in-program", "quantity": 1})
        self.assertEqual(r.status_code, 422)
        # only the organiser locks
        self.assertEqual(self.client.post(f"/api/v1/me/group-orders/{g['id']}/lock", headers=self.h(self.bob)).status_code, 403)
        self.assertEqual(self.client.post(f"/api/v1/me/group-orders/{g['id']}/move-to-cart", headers=self.h(self.bob)).status_code, 409)
        r = self.client.post(f"/api/v1/me/group-orders/{g['id']}/lock", headers=self.h(self.alice))
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertEqual(r.get_json()["group"]["status"], "locked")
        self.assertIsNone(r.get_json()["group"]["invite_code"])
        # locked: no edits
        self.assertEqual(self.client.put(f"/api/v1/me/group-orders/{g['id']}/items", headers=self.h(self.bob),
                                         json={"pack_slug": "yalda-a", "quantity": 5}).status_code, 409)
        # Bob moves HIS share into HIS staff cart (3 pack lines × 1)
        key = uuid.uuid4().hex
        r = self.client.post(f"/api/v1/me/group-orders/{g['id']}/move-to-cart", headers={**self.h(self.bob), "Idempotency-Key": key})
        self.assertEqual(r.status_code, 200, r.get_json())
        replay = self.client.post(f"/api/v1/me/group-orders/{g['id']}/move-to-cart", headers={**self.h(self.bob), "Idempotency-Key": key})
        self.assertEqual(replay.status_code, 200)
        self.assertEqual(self.client.post(f"/api/v1/me/group-orders/{g['id']}/move-to-cart", headers=self.h(self.bob)).status_code, 409)
        staff_cart = self.client.get("/api/v1/cart", headers=self.bob["headers"]).get_json()
        self.assertEqual(staff_cart["shopping_mode"], "staff")
        self.assertEqual(sorted(i["quantity"] for i in staff_cart["items"]), [1, 1, 1])
        personal = self.client.get("/api/v1/cart", headers=self.h(self.bob)).get_json()
        self.assertEqual(personal["items"], [])
        alice_cart = self.client.get("/api/v1/cart", headers=self.alice["headers"]).get_json()
        self.assertEqual(alice_cart["items"], [])  # nobody pays for anyone else
        # notifications went to both members
        with self.db.read_transaction() as conn:
            n = conn.execute("SELECT COUNT(*) FROM user_notifications WHERE kind='staff_group_locked'").fetchone()[0]
            audits = conn.execute("SELECT COUNT(*) FROM audit_logs WHERE entity_type='staff_group_order'").fetchone()[0]
        self.assertEqual(n, 2)
        self.assertGreaterEqual(audits, 4)

    def test_other_organization_and_outsiders_cannot_join_or_read(self):
        g = self.create(self.alice)
        other = self.create_organization(name="سازمان دیگر آزمایشی")
        oadmin, _ = self.make_org_admin(other["id"])
        outsider = self.add_employee(other["id"], oadmin)
        r = self.client.post("/api/v1/me/group-orders/join", headers=self.h(outsider), json={"code": g["invite_code"]})
        self.assertEqual(r.status_code, 404)
        self.assertEqual(self.client.get(f"/api/v1/me/group-orders/{g['id']}", headers=self.h(outsider)).status_code, 404)
        _, customer = self.new_customer()
        self.assertEqual(self.client.post("/api/v1/me/group-orders/join", headers=customer, json={"code": g["invite_code"]}).status_code, 404)
        self.assertEqual(self.client.post("/api/v1/me/group-orders", headers=customer, json={"title": "آزمون"}).status_code, 403)
        self.assertEqual(self.client.get("/api/v1/me/group-orders").status_code, 401)
        # same org but not joined → cannot read by id
        self.assertEqual(self.client.get(f"/api/v1/me/group-orders/{g['id']}", headers=self.h(self.bob)).status_code, 404)
        # a member who leaves the organization loses access
        self.client.post("/api/v1/me/group-orders/join", headers=self.h(self.bob), json={"code": g["invite_code"]})
        with self.db.write_transaction() as conn:
            conn.execute("UPDATE organization_memberships SET status='inactive' WHERE id=?", (self.bob["id"],))
        self.assertEqual(self.client.get(f"/api/v1/me/group-orders/{g['id']}", headers=self.h(self.bob)).status_code, 404)

    def test_no_internal_prices_in_group_view(self):
        g = self.create(self.alice)
        body = json.dumps(self.client.get(f"/api/v1/me/group-orders/{g['id']}", headers=self.h(self.alice)).get_json())
        for leak in ("cost_price", "supplier_id", "commission", "provenance", "organization_price"):
            self.assertNotIn(leak, body)

    def test_cancel_and_empty_lock(self):
        g = self.create(self.alice)
        self.assertEqual(self.client.post(f"/api/v1/me/group-orders/{g['id']}/lock", headers=self.h(self.alice)).status_code, 409)
        r = self.client.post(f"/api/v1/me/group-orders/{g['id']}/cancel", headers=self.h(self.alice))
        self.assertEqual(r.get_json()["group"]["status"], "cancelled")
        self.assertEqual(self.client.post("/api/v1/me/group-orders/join", headers=self.h(self.bob),
                                          json={"code": g["invite_code"]}).status_code, 409)

    def test_create_requires_open_program(self):
        org = self.create_organization(name="سازمان بدون برنامه")
        ah, _ = self.make_org_admin(org["id"])
        emp = self.add_employee(org["id"], ah)
        r = self.client.post("/api/v1/me/group-orders", headers=self.h(emp), json={"title": "آزمون بی‌برنامه"})
        self.assertEqual(r.status_code, 409)
        self.assertFalse(self.client.get("/api/v1/me/group-orders", headers=self.h(emp)).get_json()["can_create"])
        self.assertTrue(self.client.get("/api/v1/me/group-orders", headers=self.h(self.alice)).get_json()["can_create"])


class PackCatalogTests(OrgcatBase):
    def setUp(self):
        super().setUp()
        self.make_pack("yalda-nuts")
        self.make_pack("nowruz-draft", status="draft", occasion="nowruz")
        self.admin = self.admin_headers()

    def create_catalog(self, **extra):
        body = {"slug": "yalda-1404", "title_fa": "کاتالوگ یلدا", "season": "yalda", "year_label": "۱۴۰۴",
                "pack_slugs": ["yalda-nuts"], "cover_pack_slug": "yalda-nuts", **extra}
        r = self.client.post("/api/v1/admin/pack-catalogs", headers=self.admin, json=body)
        self.assertEqual(r.status_code, 200, r.get_json())
        return r.get_json()["catalog"]

    def test_only_admin_and_only_published_packs(self):
        _, customer = self.new_customer()
        self.assertEqual(self.client.get("/api/v1/admin/pack-catalogs", headers=customer).status_code, 403)
        r = self.client.post("/api/v1/admin/pack-catalogs", headers=self.admin,
                             json={"slug": "bad", "title_fa": "کاتالوگ بد", "season": "nowruz", "pack_slugs": ["nowruz-draft"]})
        self.assertEqual(r.status_code, 422)

    def test_draft_hidden_publish_shows_real_packs_and_unpublished_pack_disappears(self):
        c = self.create_catalog()
        self.assertEqual(self.client.get("/api/v1/storefront/pack-catalogs").get_json()["items"], [])
        self.assertEqual(self.client.get("/api/v1/storefront/pack-catalogs/yalda-1404").status_code, 404)
        r = self.client.post(f"/api/v1/admin/pack-catalogs/{c['id']}/publish", headers=self.admin)
        self.assertEqual(r.status_code, 200, r.get_json())
        items = self.client.get("/api/v1/storefront/pack-catalogs?season=yalda").get_json()["items"]
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["cover_image_url"], "/test-images/yalda-nuts-0.jpg")
        self.assertEqual(self.client.get("/api/v1/storefront/pack-catalogs?season=nowruz").get_json()["items"], [])
        detail = self.client.get("/api/v1/storefront/pack-catalogs/yalda-1404").get_json()["catalog"]
        self.assertEqual(len(detail["packs"][0]["items"]), 3)
        text = json.dumps(detail)
        for leak in ("cost_price", "supplier_id", "provenance"):
            self.assertNotIn(leak, text)
        with self.db.write_transaction() as conn:
            conn.execute("UPDATE packs SET status='draft' WHERE slug='yalda-nuts'")
        self.assertEqual(self.client.get("/api/v1/storefront/pack-catalogs").get_json()["items"], [])
        self.assertEqual(self.client.get("/api/v1/storefront/pack-catalogs/yalda-1404").status_code, 404)

    def test_publish_refused_when_empty(self):
        c = self.create_catalog(slug="empty-cat", pack_slugs=[], cover_pack_slug=None)
        r = self.client.post(f"/api/v1/admin/pack-catalogs/{c['id']}/publish", headers=self.admin)
        self.assertEqual(r.status_code, 409)

    def test_request_form_validation_and_rate_limit(self):
        base = {"organization_name": "شرکت آزمایشی", "contact_name": "کاربر آزمون", "phone": "۰۹۱۲۰۰۰۰۰۰۱",
                "occasion": "yalda", "quantity_estimate": "۱۲۰", "privacy_consent": True}
        self.assertEqual(self.client.post("/api/v1/storefront/pack-catalogs/requests", json={**base, "privacy_consent": False}).status_code, 422)
        self.assertEqual(self.client.post("/api/v1/storefront/pack-catalogs/requests", json={**base, "occasion": "x"}).status_code, 422)
        for _ in range(3):
            self.assertEqual(self.client.post("/api/v1/storefront/pack-catalogs/requests", json=base).status_code, 201)
        self.assertEqual(self.client.post("/api/v1/storefront/pack-catalogs/requests", json=base).status_code, 429)
        rows = self.client.get("/api/v1/admin/pack-catalog-requests", headers=self.admin).get_json()["items"]
        self.assertEqual(len(rows), 3)
        self.assertEqual(rows[0]["phone"], "09120000001")
        self.assertEqual(rows[0]["quantity_estimate"], 120)
        self.assertNotIn("ip_address", rows[0])
        r = self.client.post(f"/api/v1/admin/pack-catalog-requests/{rows[0]['id']}/status", headers=self.admin,
                             json={"status": "contacted", "note": "تماس گرفته شد"})
        self.assertEqual(r.get_json()["request"]["status"], "contacted")
        _, customer = self.new_customer()
        self.assertEqual(self.client.get("/api/v1/admin/pack-catalog-requests", headers=customer).status_code, 403)
