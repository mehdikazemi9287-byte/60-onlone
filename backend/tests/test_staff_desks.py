"""Staff accounts by invitation link, new goods from shops, and the uploader/approver hand-back."""
import base64
import io
import json
import tempfile
import time
import uuid

from tests.test_p0_batch2_security import _Helpers

INV = "/api/v1/admin/staff/invites"


def photo(color):
    from PIL import Image
    b = io.BytesIO()
    Image.new("RGB", (60, 60), color).save(b, "PNG")
    return base64.b64encode(b.getvalue()).decode()


class StaffAccountTests(_Helpers):
    def invite(self, **over):
        return self.client.post(INV, headers=self.admin_headers(), json={"full_name": "سارا بارگذار", "phone": "۰۹۱۲۱۱۱۲۲۳۳", "roles": ["uploader"], **over})

    def accept(self, token, password="Sara!2345x"):
        return self.client.post("/api/v1/auth/staff-invite/accept", json={"token": token, "password": password})

    def sign_in(self, who, password):
        return self.client.post("/api/v1/auth/login", json={"email": who, "password": password})

    def test_invited_person_sets_own_password_and_lands_in_own_role(self):
        r = self.invite()
        self.assertEqual(r.status_code, 201, r.get_json())
        token = r.get_json()["token"]
        with self.db.read_transaction() as c:
            self.assertNotIn(token, json.dumps([dict(x) for x in c.execute("SELECT * FROM staff_invites")]))
            self.assertNotIn(token, json.dumps([dict(x) for x in c.execute("SELECT * FROM audit_logs")]))
        see = self.client.post("/api/v1/auth/staff-invite", json={"token": token}).get_json()
        self.assertEqual((see["full_name"], see["roles"], see["phone_hint"]), ("سارا بارگذار", ["بارگذار کالا"], "•••• 2233"))
        self.assertEqual(self.accept(token, "12345678").status_code, 422)
        self.assertEqual(self.accept(token).status_code, 200)
        self.assertEqual(self.accept(token).status_code, 404)  # one use only
        r = self.sign_in("09121112233", "Sara!2345x")
        self.assertEqual(r.status_code, 200, r.get_json())
        h = {"Authorization": "Bearer " + r.get_json()["access_token"]}
        me = self.client.get("/api/v1/auth/me", headers=h).get_json()
        self.assertEqual(me["admin_access"]["staff_roles"], ["uploader"])
        self.assertEqual(self.client.get("/api/v1/admin/settlement-batches", headers=h).status_code, 403)
        self.assertEqual(self.client.get(INV, headers=h).status_code, 403)
        self.assertEqual(self.invite().status_code, 409)

    def test_expired_revoked_and_replaced_links_do_not_work(self):
        first = self.invite().get_json()["token"]
        second = self.invite().get_json()["token"]
        self.assertEqual(self.accept(first).status_code, 404)
        item = self.client.get(INV, headers=self.admin_headers()).get_json()["items"]
        self.assertEqual(len(item), 1)
        self.client.post(f"{INV}/{item[0]['id']}/revoke", headers=self.admin_headers())
        self.assertEqual(self.accept(second).status_code, 404)
        third = self.invite().get_json()["token"]
        with self.db.write_transaction() as c:
            c.execute("UPDATE staff_invites SET expires_at='2020-01-01T00:00:00.000Z' WHERE accepted_at IS NULL")
        self.assertEqual(self.accept(third).status_code, 404)
        self.assertEqual(self.client.post("/api/v1/auth/staff-invite", json={}).status_code, 404)

    def test_password_change_and_reset_link_end_old_sessions(self):
        self.accept(self.invite().get_json()["token"])
        h = {"Authorization": "Bearer " + self.sign_in("09121112233", "Sara!2345x").get_json()["access_token"]}
        time.sleep(1.1)  # sessions are cut off by whole seconds
        change = lambda cur, new: self.client.post("/api/v1/auth/password", headers=h, json={"current_password": cur, "new_password": new}).status_code
        self.assertEqual(change("wrong-one", "Newer!2345x"), 422)
        self.assertEqual(change("Sara!2345x", "Newer!2345x"), 200)
        self.assertEqual(self.client.get("/api/v1/auth/me", headers=h).status_code, 401)
        with self.db.read_transaction() as c:
            uid = c.execute("SELECT user_id FROM staff_logins").fetchone()[0]
        r = self.client.post(f"/api/v1/admin/staff/users/{uid}/password-link", headers=self.admin_headers())
        self.assertEqual(self.accept(r.get_json()["token"], "Third!2345x").status_code, 200)
        self.assertEqual(self.sign_in("09121112233", "Newer!2345x").status_code, 401)
        self.assertEqual(self.sign_in("09121112233", "Third!2345x").status_code, 200)

    def test_only_invited_numbers_work_as_a_login_name(self):
        email = f"{uuid.uuid4().hex[:8]}@example.com"
        self.client.post("/api/v1/auth/register", json={"email": email, "password": "Cust!2345x", "full_name": "مشتری", "phone": "09129998877"})
        self.assertEqual(self.sign_in("09129998877", "Cust!2345x").status_code, 401)
        self.assertEqual(self.invite(phone="123").status_code, 422)
        self.assertEqual(self.invite(roles=["root"]).status_code, 422)


class ShopProductTests(_Helpers):
    def setUp(self):
        super().setUp()
        self.media = tempfile.TemporaryDirectory()
        self.addCleanup(self.media.cleanup)
        self.app.config["MEDIA_ROOT"] = self.media.name
        with self.db.write_transaction() as c:
            c.execute("INSERT INTO categories(name_fa,slug,level) VALUES('نوشت‌افزار آزمون','t-pen','category')")

    def shop(self, nid="0499370899", slug="ghorfe-a"):
        uid, h = self.new_customer()
        r = self.client.post("/api/v1/sellers/apply", headers=h, json={"seller_kind": "shop", "legal_name": "فروشگاه", "shop_title": "لوازم‌التحریر الف", "shop_slug": slug,
                             "national_id": nid, "mobile": "09121234567", "province": "تهران", "city": "تهران", "accept_terms": True})
        self.assertIn(r.status_code, (200, 201), r.get_json())
        return r.get_json()["shop"]["id"], h

    def body(self, **over):
        return {"title_fa": "روان‌نویس آبی آزمون", "brand": "ساختگی", "category_slug": "t-pen", "unit": "عدد", "price_minor": 500000, "stock_quantity": 20,
                "specs": {"رنگ": "آبی"}, "photos": [photo("blue")], **over}

    def test_shop_from_application_to_a_product_on_the_site(self):
        sid, seller = self.shop()
        send = lambda h, **o: self.client.post("/api/v1/supplier/products", headers=h, json=self.body(**o))
        self.assertEqual(send(seller).status_code, 409)  # shop not approved yet
        _, cat = self.staff("catalog")
        self.assertEqual([x["id"] for x in self.client.get("/api/v1/admin/shop-applications", headers=cat).get_json()["items"]], [sid])
        self.assertEqual(self.client.post(f"/api/v1/admin/shop-applications/{sid}/review", headers=cat, json={"decision": "approve"}).status_code, 200)
        self.assertEqual(send(seller, photos=[]).status_code, 422)
        self.assertEqual(send(seller, category_slug="nope").status_code, 422)
        r = send(seller)
        self.assertEqual(r.status_code, 201, r.get_json())
        pid = r.get_json()["item"]["id"]
        _, up = self.staff("uploader")
        _, ap = self.staff("approver")
        self.assertEqual(self.client.get("/api/v1/admin/seller-products", headers=up).status_code, 403)
        decide = lambda **d: self.client.post(f"/api/v1/admin/seller-products/{pid}/decide", headers=ap, json=d)
        version = lambda: self.client.get("/api/v1/admin/seller-products", headers=ap).get_json()["items"][0]["row_version"]
        self.assertEqual(decide(action="return", expected_version=version()).status_code, 422)  # a reason is required
        self.assertEqual(decide(action="return", note="عکس روشن‌تر بگذارید", expected_version=version()).status_code, 200)
        mine = self.client.get("/api/v1/supplier/products", headers=seller).get_json()["items"][0]
        self.assertEqual((mine["status"], mine["review_note"]), ("needs_changes", "عکس روشن‌تر بگذارید"))
        r = self.client.put(f"/api/v1/supplier/products/{pid}", headers=seller, json=self.body(photos=[photo("navy")], keep_photos=[mine["photos"][0]["id"]]))
        self.assertEqual((r.status_code, len(r.get_json()["item"]["photos"])), (200, 2), r.get_json())
        r = decide(action="approve", expected_version=version())
        self.assertEqual(r.status_code, 200, r.get_json())
        mid = r.get_json()["item"]["master_product_id"]
        with self.db.read_transaction() as c:
            sku = c.execute("SELECT id FROM products WHERE master_product_id=? AND is_active=1", (mid,)).fetchone()[0]
            offer = c.execute("SELECT supplier_id, selling_price_minor, stock_quantity FROM seller_offers WHERE product_id=?", (sku,)).fetchall()
            self.assertEqual([tuple(o) for o in offer], [(sid, 500000, 20)])
            self.assertEqual(c.execute("SELECT is_visible FROM catalog_publications WHERE master_product_id=?", (mid,)).fetchone()[0], 1)
        self.assertEqual(decide(action="approve", expected_version=99).status_code, 409)
        # A second shop with the same item: the reviewer attaches it to the page that already exists.
        sid2, seller2 = self.shop("0013542419", "ghorfe-b")
        self.client.post(f"/api/v1/admin/shop-applications/{sid2}/review", headers=cat, json={"decision": "approve"})
        self.assertEqual(self.client.put(f"/api/v1/supplier/products/{pid}", headers=seller2, json=self.body()).status_code, 404)
        send(seller2, price_minor=480000)
        q = self.client.get("/api/v1/admin/seller-products?status=submitted", headers=ap).get_json()["items"][0]
        self.assertEqual([s["product_id"] for s in q["similar"]], [sku])
        r = self.client.post(f"/api/v1/admin/seller-products/{q['id']}/decide", headers=ap, json={"action": "approve", "expected_version": q["row_version"], "existing_product_id": sku})
        self.assertEqual((r.status_code, r.get_json()["item"]["master_product_id"]), (200, mid), r.get_json())

    def test_returned_work_reaches_the_uploader(self):
        uid, up = self.staff("uploader")
        _, ap = self.staff("approver")
        with self.db.write_transaction() as c:
            mid = c.execute("INSERT INTO master_products(public_product_id,canonical_name_fa,brand,category,status,provenance,created_by_user_id) "
                            "VALUES ('t-r','کالای برگشتی','ساختگی','t-pen','active','real',?)", (uid,)).lastrowid
        P = f"/api/v1/admin/catalog/products/{mid}"
        state = lambda: self.client.get("/api/v1/admin/catalog/my-products", headers=up).get_json()["items"][0]
        self.assertEqual(state()["state"], "waiting")
        self.assertEqual(self.client.post(P + "/return", headers=up, json={"note": "خودم"}).status_code, 403)
        self.assertEqual(self.client.post(P + "/return", headers=ap, json={"note": "وزن کالا نوشته نشده"}).status_code, 201)
        self.assertEqual((state()["state"], state()["note"]), ("returned", "وزن کالا نوشته نشده"))
        self.assertEqual(self.client.get("/api/v1/admin/dashboard", headers=up).get_json()["metrics"]["my_products_returned"], 1)
        self.assertEqual(self.client.post(P + "/returned-fixed", headers=up).status_code, 200)
        self.assertEqual(state()["state"], "waiting")


class StaffLoginHistoryTests(StaffAccountTests):
    def test_history_is_super_admin_only_and_lists_staff_not_customers(self):
        t = self.invite().get_json()["token"]
        self.accept(t)
        self.sign_in("09121112233", "wrong-one-1")
        mine = {"Authorization": "Bearer " + self.sign_in("09121112233", "Sara!2345x").get_json()["access_token"]}
        self.new_customer()
        admin = self.admin_headers()
        items = self.client.get("/api/v1/admin/staff/logins", headers=admin).get_json()["items"]
        sara = [i for i in items if i["full_name"] == "سارا بارگذار"]
        self.assertEqual({i["action"] for i in sara}, {"user.logged_in", "user.login_failed"})
        with self.db.read_transaction() as c:
            staff = {r[0] for r in c.execute("SELECT id FROM users WHERE role='admin' UNION SELECT user_id FROM staff_role_assignments WHERE revoked_at IS NULL")}
        self.assertLessEqual({i["user_id"] for i in items}, staff)
        self.assertEqual(self.client.get("/api/v1/admin/staff/logins", headers=mine).status_code, 403)
        uid = sara[0]["user_id"]
        self.assertEqual(self.client.post(f"/api/v1/admin/staff/users/{uid}/end-sessions", headers=mine, json={}).status_code, 403)
        time.sleep(1.1)
        self.assertEqual(self.client.post(f"/api/v1/admin/staff/users/{uid}/end-sessions", headers=admin, json={}).status_code, 200)
        self.assertEqual(self.client.get("/api/v1/auth/me", headers=mine).status_code, 401)
