"""Owner's price sheet: isolated synthetic goods only."""
import base64
import io

import openpyxl

from tests.base import AppTestCase

HEAD = ["ردیف", "کد کالا در سایت", "نام کالا", "قیمت فروش (تومان)", "موجودی"]


def book(*rows, head=HEAD):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["راهنما"])
    ws.append(head)
    for r in rows:
        ws.append(r)
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


class PriceSheetTest(AppTestCase):
    def setUp(self):
        super().setUp()
        self.headers = self.admin_headers()
        s = self.create_test_supplier()
        self.sid = s["supplier_id"]
        self.old = self.create_test_product_with_offer(self.sid, s["location_id"], price_minor=1_000_000, stock=7)
        other = self.create_test_supplier()
        self.new = self.create_test_product_with_offer(other["supplier_id"], other["location_id"], price_minor=9_000_000)

    def name(self, p):
        return self.db.query_one("SELECT title_fa FROM products WHERE id=?", (p["product_id"],))["title_fa"]

    def send(self, data, token=None, headers=None):
        body = {"xlsx_base64": base64.b64encode(data).decode(), "supplier_id": self.sid}
        if token:
            body["preview_token"] = token
        return self.client.post("/api/v1/admin/catalog/price-sheet", json=body, headers=headers or self.headers)

    def mine(self, p):
        return self.db.query_one("SELECT * FROM seller_offers WHERE product_id=? AND supplier_id=?", (p["product_id"], self.sid))

    def test_preview_then_confirm(self):
        data = book([1, self.old["product_id"], self.name(self.old), "۲۵۰٬۰۰۰", None],
                    [2, self.new["product_id"], self.name(self.new), 300000, 4],
                    [3, 999999, "بی‌قیمت", None, None])
        r = self.send(data)
        p = r.get_json()
        self.assertEqual((r.status_code, p["total"], p["invalid"]), (200, 2, 0), p)
        self.assertEqual([i["action"] for i in p["rows"]], ["update", "create"])
        self.assertEqual(self.mine(self.old)["selling_price_minor"], 1_000_000)
        self.assertIsNone(self.mine(self.new))
        done = self.send(data, p["preview_token"])
        self.assertEqual(done.status_code, 200, done.get_json())
        old, new = self.mine(self.old), self.mine(self.new)
        self.assertEqual((old["selling_price_minor"], old["stock_quantity"]), (2_500_000, 7))
        self.assertEqual((new["selling_price_minor"], new["stock_quantity"]), (3_000_000, 4))
        self.assertIsNotNone(new["last_price_confirmed_at"])
        self.assertEqual(self.send(data, p["preview_token"]).status_code, 409)

    def test_price_without_stock_is_not_for_sale(self):
        data = book([1, self.new["product_id"], self.name(self.new), 300000, None])
        self.send(data, self.send(data).get_json()["preview_token"])
        new = self.mine(self.new)
        self.assertEqual((new["stock_quantity"], new["last_price_confirmed_at"]), (0, None))

    def test_bad_rows_change_nothing(self):
        pid, name = self.old["product_id"], self.name(self.old)
        for row in ([1, pid, "کالای دیگر", 5000, 1], [1, pid, name, 5000.5, 1], [1, pid, name, 0, 1], [1, pid, name, "گران", 1],
                    [1, pid, name, "12,50", 1], [1, 999999, name, 5000, 1], [1, pid, name, 5000, -1]):
            p = self.send(book(row)).get_json()
            self.assertEqual((p["invalid"], p["preview_token"]), (1, None), row)
        good = [1, pid, name, 5000, 1]
        self.assertEqual(self.send(book(good, good)).get_json()["invalid"], 1)
        self.assertEqual(self.send(book(good), "x" * 64).status_code, 409)
        self.assertEqual(self.mine(self.old)["selling_price_minor"], 1_000_000)

    def test_inquiry_only_rows_wait(self):
        good = [1, self.old["product_id"], self.name(self.old), 5000, 1]
        p = self.send(book(good, [2, -5, "کالای استعلامی", 5000, 1])).get_json()
        self.assertEqual((p["valid"], p["waiting"], p["invalid"]), (1, 1, 0))
        self.assertIsNone(self.send(book([2, -5, "کالای استعلامی", 5000, 1])).get_json()["preview_token"])

    def test_tiers_are_kept(self):
        oid = self.mine(self.old)["id"]
        with self.db.write_transaction() as c:
            c.execute("INSERT INTO offer_price_tiers (offer_id, channel, organization_id, min_qty, max_qty, unit_price_minor, confirmed_at, created_by_user_id) "
                      "VALUES (?,'retail',NULL,10,NULL,900000,'2026-01-01 00:00:00',1)", (oid,))
        data = book([1, self.old["product_id"], self.name(self.old), 110000, 7])
        done = self.send(data, self.send(data).get_json()["preview_token"])
        self.assertEqual(done.status_code, 200, done.get_json())
        t = self.db.query_one("SELECT min_qty, unit_price_minor FROM offer_price_tiers WHERE offer_id=?", (oid,))
        self.assertEqual((t["min_qty"], t["unit_price_minor"]), (10, 900000))

    def test_file_and_access(self):
        self.assertEqual(self.send(b"not a workbook").status_code, 422)
        self.assertEqual(self.send(book([1, 2], head=["الف", "ب"])).status_code, 422)
        two = book([1, 2, "x", 5, 5], head=["ردیف", "کد کالا در سایت", "نام کالا", "قیمت فروش (تومان)", "قیمت فروش (ریال)"])
        self.assertEqual(self.send(two).status_code, 422)
        token, _ = self.new_customer()
        self.assertIn(self.send(book(), headers={"Authorization": f"Bearer {token}"}).status_code, (401, 403))
