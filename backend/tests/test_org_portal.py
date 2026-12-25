"""ساختگی — isolated temporary SQLite fixtures, no real accounts or SMS."""

from tests.base import AppTestCase

BASE = "/api/v1/buying/"


class Portal(AppTestCase):
    seed_data = False

    def setUp(self):
        super().setUp()
        self.employee = self.new_customer()[1]
        self.manager = self.new_customer()[1]
        self.c = self.db.connection
        e = self.c.execute
        for n in (1, 2):
            e(
                "INSERT INTO organizations(id,legal_name,display_name,national_id,status) VALUES(?,'ساختگی','ساختگی',?,'active')",
                (n, str(n)),
            )
            e("INSERT INTO buying_levels(id,name) VALUES(?,?)", (n, "ساختگی" + str(n)))
            e(
                "INSERT INTO buying_access(organization_id,level_id,enabled) VALUES(1,?,1)",
                (n,),
            )
        e("INSERT INTO buying_access(organization_id,level_id,enabled) VALUES(2,1,1)")
        e(
            "INSERT INTO organization_memberships(id,user_id,organization_id,role) VALUES(1,1,1,'employee'),(2,2,1,'procurement_agent')"
        )
        e("INSERT INTO buying_grants(membership_id,level_id,enabled) VALUES(1,1,1)")
        category = e(
            "INSERT INTO categories(name_fa,slug) VALUES('ساختگی','synthetic')"
        ).lastrowid
        for i in range(1, 22):
            e(
                "INSERT INTO products(id,slug,sku,title_fa,category_id,base_price_minor) VALUES(?,?,?,'ساختگی',?,100)",
                (i, str(i), str(i), category),
            )
            e(
                "INSERT INTO buying_prices(level_id,product_id,amount_minor) VALUES(1,?,70001),(2,?,80002)",
                (i, i),
            )
        e("INSERT INTO inventory(product_id,quantity_available) VALUES(1,5)")
        self.denied = self.client.get(BASE + "me").get_json()

    def check(self, path, headers, status=200):
        r = self.client.get(BASE + path, headers=headers)
        assert r.status_code == status, (path, r.get_json())
        assert r.headers["Cache-Control"] == "private, no-store"
        if status == 403:
            assert r.get_json() == self.denied
        return r.get_json()

    def test_denials(self):
        personal = self.new_customer()[1]
        for h in [{}, personal, {"Authorization": "Bearer invalid"}]:
            for path in ["me", "1/orders", "1/1/products", "1/1/1", "2/99/99"]:
                self.check(path, h, 403)
        for path in [
            "2/orders",
            "1/2/products",
            "2/1/products",
            "1/99/products",
            "1/1/999",
            "1/2/1",
            "2/1/1",
        ]:
            self.check(path, self.employee, 403)
        for change, undo in [
            ("UPDATE buying_grants SET enabled=0", "UPDATE buying_grants SET enabled=1"),
            ("UPDATE buying_access SET enabled=0 WHERE level_id=1", "UPDATE buying_access SET enabled=1 WHERE level_id=1"),
            ("UPDATE organizations SET status='inactive' WHERE id=1", "UPDATE organizations SET status='active' WHERE id=1"),
            ("UPDATE organization_memberships SET status='inactive' WHERE id=1",
             "UPDATE organization_memberships SET status='active' WHERE id=1"),
        ]:
            self.c.execute(change)
            self.check("1/orders", self.employee, 403 if "inactive" in change else 200)
            for path in ["me", "1/1/products", "1/1/1"]:
                self.check(path, self.employee, 403)
            self.c.execute(undo)
            self.check("1/1/products", self.employee)  # access is back, so the next refusal has its own cause

    def test_grants_and_pages(self):
        for h, n in [(self.employee, 1), (self.manager, 2)]:
            assert len(self.check("me", h)["items"][0]["levels"]) == n
        page = self.check(
            "1/1/products?q=ساختگی&category=synthetic&page=2", self.employee
        )
        assert page["total"] == 21 and len(page["items"]) == 1
        assert page["items"][0]["amount_minor"] == 70001
        assert (
            self.check("1/1/products", self.employee)["items"][0]["quantity_available"]
            == 5
        )
        assert not self.check("1/1/products?q=%25", self.employee)["items"]
        assert (
            self.check("1/2/products", self.manager)["items"][0]["amount_minor"]
            == 80002
        )
        self.c.execute(
            "UPDATE organization_memberships SET role='organization_admin' WHERE id=2"
        )
        assert len(self.check("me", self.manager)["items"][0]["levels"]) == 2

    def test_history(self):
        for h, l in [(self.employee, 1), (self.manager, 1), (self.manager, 2)]:
            for _ in range(2):
                r = self.client.post(
                    BASE + "orders",
                    headers={**h, "Idempotency-Key": "synthetic-" + str(l)},
                    json={"organization": 1, "level": l, "product": 1, "quantity": 2},
                )
                assert r.status_code == 200
        assert self.check("1/orders", self.employee)["total"] == 1
        assert self.check("1/orders", self.manager)["total"] == 3
        self.c.execute("UPDATE buying_access SET enabled=0 WHERE level_id=2")
        assert self.check("1/orders", self.manager)["total"] == 3
        self.c.execute("UPDATE buying_access SET enabled=0 WHERE organization_id=1")
        self.c.execute("UPDATE buying_prices SET amount_minor=99999")
        assert self.check("me", self.employee)["items"][0]["levels"] == []
        own = self.check("1/orders", self.employee)
        assert own["total"] == 1 and own["items"][0]["amount_minor"] == 70001
        assert self.check("1/orders", self.manager)["total"] == 3
        self.check("2/orders", self.manager, 403)
        other = self.new_customer()[1]
        self.check("1/orders", other, 403)
        self.c.execute(
            "INSERT INTO organization_memberships(id,user_id,organization_id,role) "
            "VALUES(50,3,1,'employee')"
        )
        assert self.check("1/orders", other)["total"] == 0
        self.c.execute("UPDATE organization_memberships SET role='organization_admin' WHERE user_id=3")
        assert self.check("1/orders", other)["total"] == 3
        for path in ["1/2/products", "1/2/1"]:
            self.check(path, self.manager, 403)

    def test_options_admin(self):
        url = "/api/v1/admin/infra/lead-options?q=ساختگی"
        assert self.client.get(url, headers=self.employee).status_code == 403
        r = self.client.get(url, headers=self.admin_headers())
        assert r.status_code == 200 and len(r.get_json()["products"]) == 21
        assert b"amount_minor" not in r.data

    def buy(self, headers, qty, key, **extra):
        return self.client.post(
            BASE + "orders",
            headers={**headers, "Idempotency-Key": key},
            json={"organization": 1, "product": 1, "quantity": qty, **extra},
        )

    def test_quantity_decides_the_price(self):
        self.c.execute("UPDATE buying_levels SET min_qty=1000 WHERE id=2")
        self.c.execute("UPDATE buying_prices SET amount_minor=50000 WHERE level_id=2")
        steps = self.check("1/products", self.manager)["items"][0]["tiers"]
        assert [(t["min_qty"], t["amount_minor"]) for t in steps] == [(1, 70001), (1000, 50000)]
        for qty, key in ((999, "quantity-999"), (1000, "quantity-1000")):
            assert self.buy(self.manager, qty, key).status_code == 200
        got = {o["quantity"]: o["amount_minor"] for o in self.check("1/orders", self.manager)["items"]}
        assert got == {999: 70001, 1000: 50000}
        # The cheap price cannot be picked for a small quantity, nor reached without that level.
        assert self.buy(self.manager, 1, "cheap-price", level=2).status_code == 422
        assert self.buy(self.employee, 5000, "employee-5000").status_code == 200
        assert self.check("1/orders", self.employee)["items"][0]["amount_minor"] == 70001
        assert len(self.check("1/products", self.employee)["items"][0]["tiers"]) == 1
        self.check("1/products", self.new_customer()[1], 403)
        self.c.execute("UPDATE buying_levels SET min_qty=100 WHERE id=1")
        assert self.buy(self.employee, 99, "below-minimum").status_code == 422

    def test_retry_after_price_change_keeps_the_order(self):
        first = self.buy(self.manager, 5, "retry-key-1").get_json()
        self.c.execute("UPDATE buying_prices SET amount_minor=1")
        assert self.buy(self.manager, 5, "retry-key-1").get_json() == first
        assert self.check("1/orders", self.manager)["items"][0]["amount_minor"] == 70001

    def test_org_admin_sets_member_levels(self):
        self.check("1/members", self.manager, 403)
        boss = self.new_customer()[1]
        self.c.execute("INSERT INTO organization_memberships(id,user_id,organization_id,role) VALUES(3,3,1,'organization_admin')")
        state = {m["id"]: m["levels"] for m in self.check("1/members", boss)["items"]}
        assert state == {1: [1], 2: [1, 2], 3: [1, 2]}
        post = lambda oid, mid, levels: self.client.post(f"{BASE}{oid}/members/{mid}", headers=boss, json={"levels": levels})
        assert post(1, 2, [1]).status_code == 200
        assert len(self.check("me", self.manager)["items"][0]["levels"]) == 1
        self.check("1/2/products", self.manager, 403)
        assert post(1, 1, [1, 2]).status_code == 200
        assert len(self.check("me", self.employee)["items"][0]["levels"]) == 2
        assert post(1, 1, [99]).status_code == 422 and post(1, 3, []).status_code == 422
        assert post(2, 1, [1]).status_code == 403
        assert self.client.post(BASE + "1/members/1", headers=self.manager, json={"levels": [1]}).status_code == 403

    def test_staff_sees_and_moves_orders(self):
        admin, url = self.admin_headers(), "/api/v1/admin/infra/buying-orders"
        for _ in range(2):
            assert self.buy(self.employee, 3, "staff-order").status_code == 200
        note = "SELECT COUNT(*) FROM user_notifications WHERE kind='org_order' AND link=?"
        assert self.c.execute(note, ("/admin/org-orders",)).fetchone()[0] == 1
        assert self.client.get(url, headers=self.employee).status_code == 403
        r = self.client.get(url, headers=admin).get_json()
        assert r["total"] == 1 and r["items"][0]["next"] == ["confirmed", "cancelled"]
        move = lambda **d: self.client.post(url + "/1", headers=admin, json=d).status_code
        assert move(status="delivered") == 409 and move(status="cancelled") == 422
        assert move(status="confirmed", note="تماس گرفته شد") == 200
        mine = self.check("1/orders", self.employee)["items"][0]
        assert mine["status"] == "confirmed" and mine["staff_note"] == "تماس گرفته شد"
        assert self.c.execute(note, ("/org",)).fetchone()[0] == 1

    def test_price_table_and_level_quantity(self):
        admin, url = self.admin_headers(), "/api/v1/admin/infra/"
        assert self.client.post(url + "levels", headers=admin, json={"name": "ساختگی2", "min_qty": 1000}).get_json()["id"] == 2
        t = self.client.get(url + "buying-prices?priced=1&q=21", headers=admin).get_json()
        assert t["total"] == 1 and t["items"][0]["prices"] == {"1": 70001, "2": 80002}
        assert [l["min_qty"] for l in t["levels"]] == [1, 1000]
        assert {o["id"]: o["levels"] for o in t["organizations"]} == {1: [1, 2], 2: [1]}
        assert self.client.get(url + "buying-prices", headers=self.manager).status_code == 403
