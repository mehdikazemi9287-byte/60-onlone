"""ساختگی — isolated temporary SQLite only. No external SMS provider."""

import base64
from pathlib import Path
from unittest.mock import patch
from tests.base import AppTestCase, sqlite_only
from app.api.v1.infra import seed_categories
import json
from app.services import buying_levels
from app.core.errors import PermissionError_

P = "/api/v1/catalog/infra"
A = "/api/v1/admin/infra/"


class Infra(AppTestCase):
    seed_data = False

    def setUp(self):
        super().setUp()
        self.c = self.db.connection
        self.h = self.admin_headers()
        self.cid = self.c.execute(
            "INSERT INTO categories(name_fa,slug) VALUES('ساختگی','synthetic')"
        ).lastrowid

    def product_row(self, n=1):
        self.c.execute(
            "INSERT INTO master_products(id,public_product_id,canonical_name_fa,category) VALUES(?,?,?,'synthetic')",
            (n, str(n), "ساختگی"),
        )
        self.c.execute(
            "INSERT INTO products(id,slug,sku,title_fa,brand_fa,category_id,base_price_minor,master_product_id) VALUES(?,?,?,'ساختگی',?,?,100,?)",
            (n, str(n), str(n), str(n), self.cid, n),
        )

    def test_every_listed_card_opens(self):
        """Owner round 2026-12-31, item 04: a demo row was listed while its product page answered 404."""
        self.product_row(1)
        self.product_row(2)
        self.c.execute("UPDATE products SET provenance='real'")
        self.c.execute("UPDATE master_products SET provenance='real'")
        self.c.execute("UPDATE products SET provenance='test' WHERE id=2")
        with patch("app.services.sale_eligibility.allowed_provenance", return_value=("real",)):
            listed = self.client.get(P + "/products").get_json()
            assert [i["slug"] for i in listed["items"]] == ["1"], listed["items"]
            for item in listed["items"]:
                assert self.client.get("/api/v1/storefront/products/" + item["slug"]).status_code == 200
            assert self.client.get("/api/v1/storefront/products/2").status_code == 404

    def test_filter_keeps_its_other_choices(self):
        """Item 29: after ticking one brand the other brands vanished from the list."""
        self.product_row(1)
        self.product_row(2)
        one = self.client.get(P + "/products?sort=best_selling&brand=1").get_json()
        assert one["total"] == 1 and one["facets"]["brand"] == {"1": 1, "2": 1}, one["facets"]
        both = self.client.get(P + "/products?sort=best_selling&brand=1&brand=2").get_json()
        assert both["total"] == 2
        # Two failed filters: the product counts nowhere.
        none = self.client.get(P + "/products?brand=1&color=none").get_json()
        assert none["total"] == 0 and none["facets"] == {}, none["facets"]

    def post(self, path, **data):
        r = self.client.post(A + path, json=data, headers=self.h)
        assert r.status_code == 200, r.get_json()
        return r.get_json()

    def test_seed(self):
        before = [
            tuple(r) for r in self.c.execute("SELECT * FROM categories ORDER BY id")
        ]
        seed_categories(self.c)
        total = self.c.execute("SELECT COUNT(*) FROM categories").fetchone()[0]
        seed_categories(self.c)
        assert self.c.execute("SELECT COUNT(*) FROM categories").fetchone()[0] == total
        assert before == [
            tuple(r)
            for r in self.c.execute(
                "SELECT * FROM categories ORDER BY id LIMIT ?", (len(before),)
            )
        ]
        roots = json.loads(
            (Path(__file__).parents[1] / "app/services/infra_tree.json").read_text()
        )
        assert len(roots) == 18

        def verify(nodes, parent=0):
            for name, children in nodes.items():
                rows = self.c.execute(
                    "SELECT id FROM categories WHERE name_fa=? AND COALESCE(parent_id,0)=?",
                    (name, parent),
                ).fetchall()
                assert len(rows) == 1, name
                verify(children, rows[0][0])

        verify(roots)

    def test_activation(self):
        url = P + "/category/synthetic"
        r = self.client.get(url)
        assert r.headers["X-Robots-Tag"] == "noindex" and "خبرم کن" in r.get_data(
            as_text=True
        )
        assert self.client.post(url, data={"phone": "09121234567"}).status_code == 200
        self.product_row()
        assert self.client.get(url).get_json()["status"] == "active"

    def test_recorded_specs_and_name_sizes_become_category_filters(self):
        self.product_row()
        self.product_row(2)
        self.c.execute(
            "UPDATE master_products SET specifications_json=? WHERE id=1",
            (json.dumps({"رم": "۸ گیگابایت (ساختگی)", "مدل": "X1"}, ensure_ascii=False),),
        )
        self.c.execute("UPDATE products SET title_fa='ساختگی 250گرم' WHERE id=2")
        r = self.client.get(P + "/products?category=synthetic").get_json()
        assert r["facets"]["spec.رم"] == {"۸ گیگابایت": 1}, r["facets"]
        assert r["facets"]["spec.وزن"] == {"۲۵۰ گرم": 1}, r["facets"]
        assert "spec.مدل" not in r["facets"]
        one = self.client.get(
            P + "/products", query_string={"category": "synthetic", "spec.رم": "۸ گیگابایت"}
        ).get_json()
        assert [i["id"] for i in one["items"]] == [1]
        assert not any(
            k.startswith("spec.")
            for k in self.client.get(P + "/products").get_json()["facets"]
        )

    def test_size_is_read_from_a_name_only_when_it_is_unambiguous(self):
        from app.services.product_specs import filter_values, from_title

        raw = {"package_quantity_basis": "source_declared_carton_quantity", "source_unit": "عدد", "HDMI": "دارد"}
        assert filter_values(raw, "x") == {"spec.HDMI": "دارد"}

        assert from_title("مغز گردو ۲۵۰گرم") == {"وزن": "۲۵۰ گرم"}
        assert from_title("برنج هاشمی 4.5 کیلوگرم") == {"وزن": "۴٫۵ کیلوگرم"}
        assert from_title("دلستر 1 لیتری") == {"حجم": "۱ لیتر"}
        for name in ("بیسکویت 50 گرم 12 عددی", "پک 250 گرم و 1 لیتر", "چای سیلان"):
            assert from_title(name) == {}, name

    @sqlite_only
    def test_departments_menu_lists_every_group_and_marks_empty_ones(self):
        import re
        from app.core import migrator
        from app.services import menu_tree

        self.c.execute(
            "INSERT OR IGNORE INTO categories(slug,name_fa,level) VALUES('supermarket','ساختگی','category')"
        )
        path = next(m[2] for m in migrator.discover() if m[0] == "0110")
        sql = path.read_text(encoding="utf-8")
        self.c.executescript(sql)
        count = self.c.execute("SELECT COUNT(*) FROM categories").fetchone()[0]
        self.c.executescript(sql)
        assert self.c.execute("SELECT COUNT(*) FROM categories").fetchone()[0] == count
        assert (migrator.MIGRATIONS_PG_DIR / path.name).read_text(encoding="utf-8") == sql
        pet = {s for s in re.findall(r"'(dept-pet--[a-z]+)'", sql)}
        items = self.client.get(P + "/departments").get_json()["items"]
        by = {i["slug"]: i for i in items}
        assert {c["slug"] for c in by["dept-pet"]["children"]} == pet
        assert by["dept-pet"]["status"] == "coming_soon"
        assert self.client.get(P + "/category/dept-pet--cat").status_code == 200
        assert {i["slug"] for i in items} <= {d["slug"] for d in menu_tree.spec()}
        cid = self.c.execute("SELECT id FROM categories WHERE slug='dept-pet--cat'").fetchone()[0]
        self.product_row()
        self.c.execute("UPDATE products SET category_id=? WHERE id=1", (cid,))
        items = self.client.get(P + "/departments").get_json()["items"]
        pet = next(i for i in items if i["slug"] == "dept-pet")
        assert pet["product_count"] == 1 and pet["children"][0]["slug"] == "dept-pet--cat"

    def test_test_goods_are_listed_but_never_sold_and_one_switch_hides_them(self):
        from app.services import sale_eligibility, storefront_service, test_catalog

        c = self.c
        c.execute("INSERT INTO master_products(id,public_product_id,canonical_name_fa,category,specifications_json,provenance) VALUES(91,'t91','ساختگی (تست)','synthetic',?,'test')", (json.dumps({"رم": "۸"}, ensure_ascii=False),))
        c.execute("INSERT INTO products(id,slug,sku,title_fa,brand_fa,category_id,base_price_minor,master_product_id,provenance) VALUES(91,'t91','t91','ساختگی (تست)','',?,0,91,'test')", (self.cid,))
        self.product_row()
        c.execute("INSERT INTO test_catalog(master_product_id,kind,price_minor) VALUES(91,'good',5000),(1,'price',7000)")
        test_catalog.switch(c, True)
        c.commit()
        url = P + "/products?category=synthetic"
        items = {i["id"]: i for i in self.client.get(url).get_json()["items"]}
        assert items[91]["test_price_minor"] == 5000 and items[91]["test_good"] and not items[91]["purchasable"]
        assert items[1]["price_minor"] == 100 and "test_price_minor" not in items[1]  # a real price always wins
        assert self.client.get(url + "&min_price=4000").get_json()["total"] == 1
        d = self.client.get("/api/v1/storefront/products/t91").get_json()
        assert d["sale_blocker"] == "test_product" and d["cta"] == "coming_soon" and d["noindex"], d["cta"]
        assert d["test_price_minor"] == 5000 and not d["price_minor"]
        assert sale_eligibility.eligible_offer_conn(c, 91) is None or not sale_eligibility.eligible_offer_conn(c, 91)["id"]
        assert not self.client.get(P + "/status/synthetic").get_json()["test_only"]
        assert self.client.post("/api/v1/admin/infra/test-catalog", json={"enabled": False}).status_code in (401, 403)
        r = self.client.post("/api/v1/admin/infra/test-catalog", json={"enabled": False}, headers=self.h)
        assert r.status_code == 200 and not r.get_json()["enabled"], r.get_json()
        items = self.client.get(url).get_json()["items"]
        assert [i["id"] for i in items] == [1] and "test_price_minor" not in items[0]
        assert c.execute("SELECT COUNT(*) FROM test_catalog").fetchone()[0] == 2
        test_catalog.switch(c, True)
        c.commit()
        assert self.client.get(url).get_json()["total"] == 2

    def test_test_goods_file_loads_once(self):
        from app.core.deps import get_db
        from scripts.load_test_catalog import load

        self.c.commit()
        with self.app.app_context():
            n = load(get_db())
            assert n["goods"] > 300 and n["enabled"], n
            assert load(get_db()) is None  # once only
        # Every test good says so in its name and none has a sellable offer.
        assert not self.c.execute("SELECT COUNT(*) FROM products WHERE provenance='test' AND title_fa NOT LIKE '%(تست)'").fetchone()[0]
        assert not self.c.execute("SELECT COUNT(*) FROM seller_offers so JOIN products p ON p.id=so.product_id WHERE p.provenance='test'").fetchone()[0]
        shelf = self.client.get(P + "/test-shelf").get_json()["items"]
        assert shelf and all(i["test_price_minor"] > 0 for i in shelf)

    def test_extra_test_goods_fill_empty_shelves_and_follow_the_switch(self):
        import json

        from app.core.deps import get_db
        from scripts import load_test_catalog as loader

        rows = json.loads(loader.EXTRA.read_text(encoding="utf-8"))
        assert all(r[0].startswith("test-") and r[2].endswith("(تست)") and r[4] > 0 for r in rows)
        self.c.execute("INSERT OR IGNORE INTO categories(slug,name_fa,level) VALUES('dept-pet--fish','آبزیان','category')")
        self.c.commit()
        known = {r[0] for r in self.c.execute("SELECT slug FROM categories")}
        with self.app.app_context():
            assert loader.load_extra(get_db()) == sum(r[1] in known for r in rows) >= 2
            assert loader.load_extra(get_db()) == 0  # repeat adds nothing
        got = self.c.execute("SELECT is_active, base_price_minor, provenance FROM products WHERE slug LIKE 'test-%'").fetchall()
        assert {tuple(r) for r in got} == {(0, 0, "test")}  # the switch is off here, so they stay hidden

    def test_test_prices_fill_only_matching_real_goods(self):
        import json
        from unittest import mock

        from app.core.deps import get_db
        from scripts import load_test_catalog as loader

        self.product_row()
        self.product_row(2)
        mid = lambda i: self.c.execute("SELECT master_product_id FROM products WHERE id=?", (i,)).fetchone()[0]  # noqa: E731
        name = self.c.execute("SELECT title_fa FROM products WHERE id=1").fetchone()[0]
        self.c.commit()
        path = mock.Mock(read_text=lambda **_: json.dumps([[1, name, 5000], [1, name, 9000], [2, "کالای دیگری", 7000], [99999, "x", 1]]))
        with self.app.app_context(), mock.patch.object(loader, "PRICES", path):
            assert loader.load_prices(get_db()) == 1
            assert loader.load_prices(get_db()) == 0  # repeat adds nothing
        got = self.c.execute("SELECT master_product_id, price_minor FROM test_catalog").fetchall()
        assert [tuple(r) for r in got] == [(mid(1), 5000)]
        assert self.c.execute("SELECT enabled FROM test_catalog_state").fetchone()[0] == 0  # switch untouched
        rows = json.loads(loader.PRICES.read_text(encoding="utf-8"))
        assert len(rows) > 1300 and all(p > 0 and p % 10000 == 0 for _, _, p in rows)

    def test_filters(self):
        self.product_row()
        self.product_row(2)
        for k in ("width", "hidden"):
            self.post(
                "define",
                category=self.cid,
                name=k,
                code=k,
                kind="number",
                filter="on" if k == "width" else "",
            )
        data = b"master,code,value\n1,width,3\n2,width,4\n1,hidden,9"
        self.post("values", file=base64.b64encode(data).decode())
        r = self.client.get(P + "/products?attr.width=3").get_json()
        assert (
            r["total"] == 1
            and r["facets"]["attr.width"] == {"3": 1, "4": 1}  # the other choice stays offered (item 29)
            and "attr.hidden" not in r["facets"]
        )
        self.c.execute(
            "UPDATE products SET title_fa='ساختگی دوم',created_at='2024-01-01' WHERE id=2"
        )
        self.c.execute(
            """INSERT INTO orders(order_number,user_id,status,subtotal_minor,total_minor,recipient_name,recipient_phone,shipping_province,shipping_city,shipping_line1)
        VALUES('synthetic',1,'paid',100,100,'test','test','test','test','test')"""
        )
        self.c.execute(
            """INSERT INTO order_items(order_id,product_id,title_fa,sku,unit_price_minor,quantity,line_total_minor)
        VALUES(1,1,'test','1',100,1,100)"""
        )
        self.post(
            "listing",
            product=1,
            color="red",
            seller_type="direct",
            fast="on",
            list_minor=200,
        )
        with patch(
            "app.services.catalog_service.sale_eligibility.eligible_offers_db",
            return_value={
                i: {"selling_price_minor": 100 * i, "available": 1} for i in [1, 2]
            },
        ):
            assert (
                self.client.get(
                    P
                    + "/products?fast=1&seller_type=direct&color=red&brand=1&in_stock=1&min_price=100&max_price=100"
                ).get_json()["total"]
                == 1
            )
            for sort, first in [
                ("price_asc", 1),
                ("price_desc", 2),
                ("newest", 1),
                ("relevance&q=ساختگی", 1),
                ("discount", 1),
                ("best_selling", 1),
            ]:
                r = self.client.get(P + "/products?page_size=1&sort=" + sort).get_json()
                assert r["items"][0]["id"] == first and r["total"] == 2

    def test_equal_rank_puts_pictured_goods_first(self):
        self.product_row()
        self.product_row(2)
        self.c.execute("UPDATE master_products SET image_urls_json='[\"/images/catalog/synthetic.jpg\"]' WHERE id=1")
        self.c.commit()
        for sort in ("relevance", "best_selling"):
            r = self.client.get(P + "/products?sort=" + sort).get_json()
            assert [i["id"] for i in r["items"]] == [1, 2], (sort, r["items"])
        assert self.client.get(P + "/products?sort=newest").get_json()["total"] == 2

    def test_words_and_shelf(self):
        self.product_row()
        self.c.execute("UPDATE products SET title_fa='سس خردل بطر دایره‌ای 335 گرم', brand_fa='کاله' WHERE id=1")
        shelf = self.c.execute("INSERT INTO categories(name_fa,slug,parent_id,level) VALUES('سس','synthetic--sauce',?,'subcategory')", (self.cid,)).lastrowid
        family = self.c.execute("INSERT INTO product_families(slug,title_fa,category_id,provenance) VALUES('f-1','سس',?,'real')", (shelf,)).lastrowid
        self.c.execute("UPDATE master_products SET family_id=? WHERE id=1", (family,))
        self.c.commit()

        def total(**args):
            r = self.client.get(P + "/products", query_string=args)
            self.assertEqual(r.status_code, 200, r.get_json())
            return r.get_json()["total"]

        for q in ("خردل کاله", "کاله خردل", "خردل ۳۳۵", "دايره اي", "دایره‌ای"):
            with self.subTest(q=q):
                self.assertEqual(total(q=q), 1)
        self.assertEqual(total(q="خردل مهرام"), 0)
        self.assertEqual(total(category="synthetic--sauce"), 1)
        self.assertEqual(total(category="synthetic"), 1)
        node = self.client.get(P + "/category/synthetic--sauce").get_json()
        self.assertEqual(node["product_count"], 1)

    def test_private(self):
        self.product_row()
        h = self.new_customer()[1]
        uid = self.c.execute("SELECT id FROM users WHERE role='customer'").fetchone()[0]
        self.c.execute(
            "INSERT INTO organizations(id,legal_name,display_name,national_id,status) VALUES(1,'ساختگی','ساختگی','12345678901','active')"
        )
        for n in (1, 2, 3):
            self.post("levels", name=str(n))
            self.post("prices", level=n, product=1, amount_minor=7712340 + n)
            self.post("access", organization=1, level=n, enabled="on")
        url = "/api/v1/buying/1/1/1"
        for headers, status in [({}, 403), (h, 403)]:
            r = self.client.get(url, headers=headers)
            assert (
                r.status_code == status
                and b"771234" not in r.data
                and "no-store" in r.headers["Cache-Control"]
            )
            for route in [
                P + "/products",
                P + "/category/synthetic",
                P + "/menu",
                "/api/v1/products",
            ]:
                r = self.client.get(route, headers=headers)
                assert r.status_code == 200 and b"771234" not in r.data
        with self.assertRaises(PermissionError_):
            buying_levels.quote(self.c, uid, 1, 1, 1)
        mid = self.c.execute(
            "INSERT INTO organization_memberships(organization_id,user_id) VALUES(1,?)",
            (uid,),
        ).lastrowid
        self.post("access", organization=1, level=1, membership=mid, enabled="on")
        assert self.client.get(url, headers=h).get_json()["amount_minor"] == 7712341
        for n in [2, 3]:
            assert (
                self.client.get(f"/api/v1/buying/1/{n}/1", headers=h).status_code == 403
            )
        self.c.execute(
            "UPDATE organization_memberships SET role='procurement_agent' WHERE id=?",
            (mid,),
        )
        # Levels set for this person keep applying as an agent; without any, an agent has every level.
        assert self.client.get("/api/v1/buying/1/3/1", headers=h).status_code == 403
        self.c.execute("DELETE FROM buying_grants")
        assert self.client.get("/api/v1/buying/1/3/1", headers=h).status_code == 200
        for _ in range(2):
            r = self.client.post(
                "/api/v1/buying/orders",
                headers={**h, "Idempotency-Key": "synthetic"},
                json=dict(organization=1, level=3, product=1, quantity=10),
            )
            assert r.get_json() == {"order_id": 1}

    def test_lead(self):
        url = "/api/v1/event-leads"
        phone = "09121234567"
        with patch("app.services.otp_service.deliver_code") as send:
            send.return_value = {"sent": True}
            assert (
                self.client.post(url + "/code", json={"phone": phone}).status_code
                == 200
            )
            code = send.call_args.args[0]["code"]
            assert (
                self.client.post(url + "/code", json={"phone": phone}).status_code
                >= 400
            )
        data = dict(
            phone=phone,
            code=code,
            name="ساختگی",
            occasion="test",
            wanted="test",
            quantity=20,
            need_date="2027-01-01",
        )
        assert self.client.post(url, json=data).status_code == 201
        assert self.client.post(url, json=data).status_code >= 400
        self.post("follow", lead=1, status="contact", owner=1)
        self.post(
            "convert",
            lead=1,
            organization="ساختگی",
            national_id="12345678901",
            verified="on",
        )
        assert (
            len(self.client.get(A + "leads/1", headers=self.h).get_json()["history"])
            == 3
        )

    @sqlite_only
    def test_archive_on_synthetic_copy(self):
        import sqlite3

        copy = sqlite3.connect(":memory:")
        self.c.backup(copy)
        rows = self.c.execute("SELECT * FROM categories").fetchall()
        for p in sorted(
            (Path(__file__).parents[1] / "rollback").glob("01*_infra*.sql"),
            reverse=True,
        ):
            copy.executescript(p.read_text())
        assert copy.execute("SELECT * FROM categories").fetchall() == list(
            map(tuple, rows)
        )
        assert not copy.execute("PRAGMA foreign_key_check").fetchall()
        assert (
            copy.execute("SELECT COUNT(*) FROM archived_buying_orders").fetchone()[0]
            == 0
        )

    def test_pre_infra_upgrade_and_archive(self):
        from app.core.db import Database
        from app.core.migrator import upgrade

        original = Database(":memory:")
        directory = Path(self.tmpdir) / "baseline"
        directory.mkdir()
        for p in (Path(__file__).parents[1] / "migrations").glob("00*.sql"):
            (directory / p.name).symlink_to(p)
        upgrade(original, directory)
        original.execute(
            "INSERT INTO categories(name_fa,slug) VALUES('ساختگی','synthetic-baseline')"
        )
        clone = Database(":memory:")
        original.connection.backup(clone.connection)
        before = [
            tuple(r) for r in original.query("SELECT * FROM categories ORDER BY id")
        ]
        assert upgrade(clone) == ["0100", "0101", "0102", "0103", "0104", "0105", "0106", "0107", "0108", "0109", "0110", "0111", "0112", "0113", "0114", "0115", "0116", "0117", "0118", "0119", "0120", "0121"]
        clone.execute("INSERT INTO buying_levels(name) VALUES('ساختگی')")
        for path in sorted(
            (Path(__file__).parents[1] / "rollback").glob("01*_infra*.sql"),
            reverse=True,
        ):
            clone.executescript(path.read_text())
        for db in (original, clone):
            assert [
                tuple(r) for r in db.query("SELECT * FROM categories WHERE COALESCE(seed_source,'')<>'menu20261223' ORDER BY id")
            ] == before
            assert not db.query("PRAGMA foreign_key_check")
        assert clone.query_one("SELECT name FROM archived_buying_levels")[0] == "ساختگی"

    def test_sheet_and_inheritance(self):
        import openpyxl, io

        parent = self.c.execute(
            "INSERT INTO categories(name_fa,slug,level) VALUES('ساختگی','synthetic-root','department')"
        ).lastrowid
        self.c.execute(
            "UPDATE categories SET parent_id=? WHERE id=?", (parent, self.cid)
        )
        self.product_row()
        self.post(
            "define",
            category=parent,
            name="ساختگی",
            code="synthetic_material",
            kind="enum",
            options="الف،ب",
            filter="on",
            tile="on",
        )
        book = openpyxl.Workbook()
        book.active.append(["master", "code", "value"])
        book.active.append([1, "synthetic_material", "opt1"])
        blob = io.BytesIO()
        book.save(blob)
        self.post("values", file=base64.b64encode(blob.getvalue()).decode())
        r = self.client.get(
            P + "/products?category=synthetic-root&attr.synthetic_material=opt1"
        ).get_json()
        assert r["total"] == 1, r
        assert (
            self.client.get(P + "/status/synthetic-root").get_json()["product_count"]
            == 1
        )
        self.post("values", master=1, code="synthetic_material", value="opt2")
        assert (
            self.client.get(P + "/products?attr.synthetic_material=opt1").get_json()[
                "total"
            ]
            == 0
        )
