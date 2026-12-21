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
        for change in [
            "UPDATE buying_grants SET enabled=0",
            "UPDATE buying_access SET enabled=0 WHERE level_id=1",
            "UPDATE organizations SET status='inactive' WHERE id=1",
            "UPDATE organization_memberships SET status='inactive' WHERE id=1",
        ]:
            self.c.execute("SAVEPOINT scenario")
            self.c.execute(change)
            self.check("1/orders", self.employee, 403 if "inactive" in change else 200)
            for path in ["me", "1/1/products", "1/1/1"]:
                self.check(path, self.employee, 403)
            self.c.execute("ROLLBACK TO scenario")
            self.c.execute("RELEASE scenario")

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
            "INSERT INTO organization_memberships(user_id,organization_id,role) "
            "VALUES(3,1,'employee')"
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
