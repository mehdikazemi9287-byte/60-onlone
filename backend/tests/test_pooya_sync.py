"""pooyapro.com sync: read the cards, match by Pouya's code, list price only, nothing invented, deleted or overwritten."""
import json
from unittest import mock

from scripts import sync_pooya_protein as ps
from tests.base import AppTestCase


def card(section, code, name, pack="بسته 1 کیلو گرمی", stock=20, price="29,000,000", vat=False, img="/image/products/a.png"):
    tail = f"<span><b>{price}</b></span><span>0</span>" if price else "<span>ثبت سفارش از طریق تماس</span>"
    return (f'<article><a href="https://pooyapro.com/fa/products/{section}/{code}/x"><img alt="{name}" src="https://pooyapro.com{img}"></a><div><a>{name}</a>'
            f'<span>{code}</span><span>{pack}</span><span>موجودی: {stock}</span>{"<span>+10٪ مالیات و ارزش افزوده</span>" if vat else ""}{tail}</div></article>')


def goods(*extra):
    filler = [card("Chicken", 90000000 + i, f"مرغ آزمون {i}") for i in range(ps.MIN_GOODS)]
    return {g["code"]: g for g in ps.parse("".join([*extra, *filler]))}


class PooyaSyncTests(AppTestCase):
    def setUp(self):
        super().setUp()
        with self.db.write_transaction() as c:
            for slug in ("protein-fresh", "protein-fresh--poultry", "protein-fresh--red-meat--lamb"):
                if not c.execute("SELECT 1 FROM categories WHERE slug=?", (slug,)).fetchone():
                    c.execute("INSERT INTO categories (slug, name_fa) VALUES (?,'[TEST ONLY]')", (slug,))
            self.mid = c.execute("INSERT INTO master_products (public_product_id, canonical_name_fa, brand, category, status, provenance, description_fa) "
                                 "VALUES ('pp-1','ران گوسفندی دستی',?,'protein-fresh','active','real','متن ادمین')", (ps.BRAND,)).lastrowid
            c.execute("INSERT INTO product_identifiers_legacy (master_product_id, identifier_type, identifier_value, issuer) VALUES (?,'SUPPLIER_SKU','80102296',?)", (self.mid, ps.BRAND))
            c.execute("INSERT INTO catalog_publications (master_product_id, slug, category_slug, publication_reason, created_at, updated_at) VALUES (?,'pp-1','protein-fresh','t','2026-01-01','2026-01-01')", (self.mid,))

    def row(self, code):
        return dict(self.db.query_one("SELECT m.*, cp.verified_price_minor AS price, cp.price_status, cp.is_purchasable, cp.category_slug FROM product_identifiers_legacy i "
                                      "JOIN master_products m ON m.id=i.master_product_id JOIN catalog_publications cp ON cp.master_product_id=m.id WHERE i.identifier_value=?", (code,)))

    def shown(self):
        return self.client.get("/api/v1/storefront/products/pp-1").get_json(), self.client.get("/api/v1/storefront/products?q=ران گوسفندی دستی").get_json()["items"][0]

    def test_parse(self):
        a, b, c = ps.parse(card("Lamb", 80102296, "ران") + card("Lamb-Bulk", 80102021, "نیم شقه", price=None) + card("Chicken", 80103066, "فیله", price="۹,۶۸۴,۰۰۰", vat=True, img="/image/ImageNotFound.webp"))
        self.assertEqual((a["price"], a["stock"], a["pack"], a["image"]), (29_000_000, 20, "بسته 1 کیلو گرمی", "https://pooyapro.com/image/products/a.png"))
        self.assertIsNone(b["price"])
        self.assertEqual((c["price"], c["vat"], c["image"]), (9_684_000, True, None))

    def test_sold_out_badge_is_not_the_stock(self):
        # Exact card of the live site, 2026-12-26: the badge «اتمام موجودی» comes before the name.
        html = ('<article><span></span><a href="https://pooyapro.com/fa/products/Offal/10501006/x"><img src="https://pooyapro.com/image/products/k.png"></a>'
                '<span>اتمام موجودی</span><div><a>كله و پاچه گوسفندي یک دست</a><div><span>10501006</span><span>1بسته</span><span>موجودی: 0</span></div>'
                '<div><div><span><b>27,500,000</b><svg><title>ریال</title></svg></span></div><div><button></button><span>0</span></div></div></div></article>')
        g, = ps.parse(html)
        self.assertEqual((g["name"], g["pack"], g["stock"], g["price"]), ("كله و پاچه گوسفندي یک دست", "1بسته", 0, 27_500_000))

    def test_good_with_a_sale_sku_shows_the_price(self):
        with self.db.write_transaction() as c:
            cat = c.execute("SELECT id FROM categories WHERE slug='protein-fresh'").fetchone()[0]
            c.execute("INSERT INTO products (sku, slug, title_fa, category_id, base_price_minor, master_product_id, is_active, provenance) VALUES ('60-T1','sku-pp-1','ران گوسفندی دستی',?,0,?,1,'real')", (cat, self.mid))
        ps.apply(self.db, goods(card("Lamb", 80102296, "ران")))
        with mock.patch("app.services.launch_policy.category_ids", return_value=None):
            d = self.client.get("/api/v1/storefront/products/sku-pp-1").get_json()
            item = self.client.get("/api/v1/storefront/products?q=ران گوسفندی دستی").get_json()["items"][0]
        self.assertEqual((d["list_price_minor"], d["price_minor"], item["list_price_minor"], item["purchasable"]), (29_000_000, None, 29_000_000, False))

    def test_reads_pages_until_nothing_new(self):
        page = {"Lamb?page=1": card("Lamb", 80102296, "ران"), "Lamb?page=2": card("Lamb", 80102297, "ماهیچه")}
        got = ps.read_site(lambda u: page.get(u.rsplit("/", 1)[1], ""), pause=0)
        self.assertEqual(sorted(got), ["80102296", "80102297"])

    def test_apply(self):
        out = ps.apply(self.db, goods(card("Lamb", 80102296, "ران سایت"), card("Lamb-Bulk", 80102021, "نیم شقه", price=None), card("Offal", 10501006, "پاچه گوسفندی", stock=0)))
        self.assertEqual((out["site"], out["added"], out["held"]), (103, 102, []))
        old = self.row("80102296")
        self.assertEqual((old["price"], old["price_status"], old["is_purchasable"]), (29_000_000, "verified", 0))
        self.assertEqual((old["canonical_name_fa"], old["description_fa"], old["category_slug"]), ("ران گوسفندی دستی", "متن ادمین", "protein-fresh"))
        self.assertIsNone(self.row("80102021")["price"])
        self.assertIsNone(self.row("10501006")["price"])
        self.assertEqual(self.row("10501006")["category_slug"], "protein-fresh--red-meat--lamb")
        with mock.patch("app.services.launch_policy.category_ids", return_value=None):
            detail, item = self.shown()
        self.assertEqual((detail["list_price_minor"], detail["price_minor"]), (29_000_000, None))
        self.assertEqual((item["list_price_minor"], item["purchasable"]), (29_000_000, False))
        self.assertEqual(ps.apply(self.db, goods(card("Lamb", 80102296, "ران سایت"), card("Lamb-Bulk", 80102021, "نیم شقه", price=None), card("Offal", 10501006, "پاچه گوسفندی", stock=0)))["added"], 0)
        # Gone from the site: no price, still listed.
        self.assertEqual(ps.apply(self.db, goods())["unlisted"], 1)
        self.assertIsNone(self.row("80102296")["price"])

    def test_stale_price_is_hidden(self):
        ps.apply(self.db, goods(card("Lamb", 80102296, "ران")))
        with self.db.write_transaction() as c:
            c.execute("UPDATE catalog_publications SET updated_at='2026-01-01T00:00:00Z' WHERE master_product_id=?", (self.mid,))
        with mock.patch("app.services.launch_policy.category_ids", return_value=None):
            self.assertIsNone(self.shown()[0]["list_price_minor"])

    def test_big_jump_is_held_once(self):
        ps.apply(self.db, goods(card("Lamb", 80102296, "ران")))
        jump = goods(card("Lamb", 80102296, "ران", price="290,000,000"))
        self.assertEqual(ps.apply(self.db, jump)["held"], [{"code": "80102296", "from": 29_000_000, "to": 290_000_000}])
        self.assertIsNone(self.row("80102296")["price"])
        self.assertEqual(ps.apply(self.db, jump)["held"], [])
        self.assertEqual(self.row("80102296")["price"], 290_000_000)

    def test_broken_read_changes_nothing(self):
        with self.assertRaises(RuntimeError):
            ps.apply(self.db, dict(list(goods().items())[:5]))
        self.assertIsNone(self.row("80102296")["price"])
        self.assertIsNone(self.db.query_one("SELECT 1 FROM audit_logs WHERE action=?", (ps.ACTION,)))

    def test_health_shows_last_run(self):
        health = lambda: self.client.get("/api/v1/health").get_json().get("pooya_sync")
        self.assertIsNone(health())
        ps.record_failure(self.db, TimeoutError("x"))
        self.assertEqual((health()["ok"], health()["error"]), (False, "TimeoutError"))
        ps.apply(self.db, goods())
        self.assertEqual((health()["ok"], health()["site"], health()["priced"]), (True, 100, 100))

    def test_product_page_hides_notes_and_test_price(self):
        with self.db.write_transaction() as c:
            c.execute("UPDATE test_catalog_state SET enabled=1 WHERE id=1")
            c.execute("INSERT INTO test_catalog (master_product_id, kind, price_minor) VALUES (?,'price',7000000)", (self.mid,))
            c.execute("UPDATE master_products SET specifications_json=? WHERE id=?", (json.dumps({"stock": None, "pooyapro": {"price": 1}}), self.mid))
            other = c.execute("INSERT INTO master_products (public_product_id, canonical_name_fa, brand, category, status, provenance) VALUES ('ot-1','کالای برند دیگر','برند دیگر','protein-fresh','active','real')").lastrowid
            c.execute("INSERT INTO catalog_publications (master_product_id, slug, category_slug, publication_reason, created_at, updated_at) VALUES (?,'ot-1','protein-fresh','t','2026-01-01','2026-01-01')", (other,))
            c.execute("INSERT INTO test_catalog (master_product_id, kind, price_minor) VALUES (?,'price',5000000)", (other,))
        # Unpriced Pouya goods are by inquiry; other brands keep their labelled test price.
        self.assertIsNone(self.client.get("/api/v1/storefront/products/pp-1").get_json()["test_price_minor"])
        self.assertEqual(self.client.get("/api/v1/storefront/products/ot-1").get_json()["test_price_minor"], 5_000_000)
        with mock.patch("app.services.launch_policy.category_ids", return_value=None):
            held = goods(card("Lamb", 80102296, "ران"))
            ps.apply(self.db, held); ps.apply(self.db, held)
            d = self.shown()[0]
        self.assertEqual((d["test_price_minor"], d["source_price_minor"]), (None, 29_000_000))
        self.assertFalse({"stock", "pooyapro", ps.NOTE} & {x["label"] for x in d["product"]["specs"]})
        self.assertNotIn("pooyapro", json.loads(self.row("80102296")["specifications_json"]))

    def test_category_page_shows_price_or_inquiry(self):
        ps.apply(self.db, goods(card("Lamb", 80102296, "ران"), card("Lamb-Bulk", 80102021, "نیم شقه آزمون", price=None)))
        with mock.patch("app.services.launch_policy.category_ids", return_value=None):
            get = lambda q: self.client.get("/api/v1/catalog/infra/products?q=" + q).get_json()["items"][0]
            priced, call = get("ران گوسفندی دستی"), get("نیم شقه آزمون")
        self.assertEqual((priced["source_price_minor"], priced["price_minor"], priced["purchasable"]), (29_000_000, None, False))
        self.assertEqual((call.get("source_price_minor"), call["inquiry_only"], call.get("test_price_minor")), (None, True, None))

    def test_brand_filter_finds_older_goods_without_a_brand_name(self):
        with self.db.write_transaction() as c:
            cat = c.execute("SELECT id FROM categories WHERE slug='protein-fresh'").fetchone()[0]
            for sku, title, master in (("60-T1", "ران گوسفندی دستی", self.mid), ("60-T2", "کالای بی‌برند دیگر", None)):
                c.execute("INSERT INTO products (sku, slug, title_fa, category_id, base_price_minor, master_product_id, is_active, provenance) VALUES (?,?,?,?,0,?,1,'real')", (sku, sku.lower(), title, cat, master))
        with mock.patch("app.services.launch_policy.category_ids", return_value=None):
            r = self.client.get("/api/v1/catalog/infra/products?category=protein-fresh&brand=" + ps.BRAND).get_json()
        self.assertEqual([(i["sku"], i["brand_fa"]) for i in r["items"]], [("60-T1", ps.BRAND)])
        self.assertEqual(r["facets"]["brand"], {ps.BRAND: 1})
