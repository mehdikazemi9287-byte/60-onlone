"""Stitch 182/183 — POST /bulk-orders/parse-sheet (read-only spreadsheet → lines) and the organization access rule
for the panel that uses it (D-2026-11-29-2 / D-2026-11-30-1: organization prices only for purchasing roles).

Isolated synthetic SQLite DB per test (tests/base.py). Sheet contents below are labelled test fixtures."""
import io

from tests.base import AppTestCase

URL = "/api/v1/bulk-orders"
SLUG = "office-paper-a4-carton"


def _xlsx(rows) -> bytes:
    import openpyxl
    wb = openpyxl.Workbook()
    ws = wb.active
    for r in rows:
        ws.append(r)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


class BulkSheetTests(AppTestCase):
    def setUp(self):
        super().setUp()
        _, self.headers = self.new_customer()

    def upload(self, data: bytes, name: str, headers=None):
        return self.client.post(URL + "/parse-sheet", headers=headers if headers is not None else self.headers,
                                data={"file": (io.BytesIO(data), name)}, content_type="multipart/form-data")

    def test_requires_login(self):
        self.assertEqual(self.upload(b"x", "a.csv", headers={}).status_code, 401)

    def test_xlsx_lines_without_prices_and_writes_nothing(self):
        data = _xlsx([
            ["فهرست آزمایشی (TEST)"],
            ["کد کالا", "نام کالا", "تعداد", "واحد", "برند دلخواه", "قیمت"],
            [f"https://60online.test/products/{SLUG}", "کاغذ (آزمایشی)", 25, "کارتن", "", 1],
            ["", "خرمای آزمایشی", "۱۲۰", "کیلو", "بم", 999],
            [None, None, None, None, None, None],
            ["", "ردیف بد", "دو", "", "", ""],
        ])
        r = self.upload(data, "order.xlsx")
        self.assertEqual(r.status_code, 200, r.get_json())
        body = r.get_json()
        self.assertEqual([l["quantity"] for l in body["lines"]], [25, 120])
        self.assertEqual(body["lines"][0]["slug"], SLUG)
        self.assertIsNone(body["lines"][1]["slug"])
        self.assertEqual(body["lines"][1]["brand_preference"], "بم")
        self.assertTrue(all("price" not in k for l in body["lines"] for k in l))  # price column ignored
        self.assertEqual([e["row"] for e in body["errors"]], [6])
        self.assertEqual(self.db.query_one("SELECT COUNT(*) n FROM bulk_orders")["n"], 0)
        # The parsed lines feed the existing preview unchanged.
        lines = [{k: v for k, v in l.items() if k in ("slug", "title", "quantity", "unit", "brand_preference") and v}
                 for l in body["lines"]]
        for l in lines:
            if "slug" in l:
                l.pop("title", None)
        p = self.client.post(URL + "/preview", json={"buyer_kind": "person", "occasion": "staff", "lines": lines},
                             headers=self.headers)
        self.assertEqual(p.status_code, 200, p.get_json())
        self.assertEqual(p.get_json()["lines"][1]["price_kind"], "inquiry")

    def test_csv_utf8_and_duplicates(self):
        text = "نام کالا,تعداد\nبرنج آزمایشی,10\nروغن آزمایشی,0\n"
        body = self.upload(text.encode("utf-8-sig"), "list.csv").get_json()
        self.assertEqual(len(body["lines"]), 1)
        self.assertEqual(len(body["errors"]), 1)
        dup = f"کد کالا,تعداد\n{SLUG},1\n{SLUG},2\n".encode()
        self.assertEqual(len(self.upload(dup, "d.csv").get_json()["errors"]), 1)

    def test_rejects_bad_files(self):
        self.assertEqual(self.upload(b"hello", "a.pdf").status_code, 422)
        self.assertEqual(self.upload(b"not a zip", "a.xlsx").status_code, 422)
        self.assertEqual(self.upload("ستون,دیگر\n1,2\n".encode(), "a.csv").status_code, 422)
        self.assertEqual(self.upload(b"", "a.csv").status_code, 422)
        self.assertIn(self.upload(b"a" * 1_100_000, "big.csv").status_code, (413, 422))

    def test_org_prices_only_for_purchasing_roles_of_that_org(self):
        org, admin_headers, _, employee = self.org_fixture(credit_minor=0)
        body = {"buyer_kind": "organization", "organization_id": org["id"], "occasion": "staff",
                "lines": [{"slug": SLUG, "quantity": 3}]}
        # Purchasing role of this organization: allowed.
        self.assertEqual(self.client.post(URL + "/preview", json=body, headers=admin_headers).status_code, 200)
        # Plain employee and an outsider: answered like an unknown organization (no org price, no leak).
        emp = {"Authorization": employee["headers"]["Authorization"]}
        self.assertEqual(self.client.post(URL + "/preview", json=body, headers=emp).status_code, 404)
        self.assertEqual(self.client.post(URL + "/preview", json=body, headers=self.headers).status_code, 404)
        # Admin of another organization: same.
        other = self.create_organization()
        other_admin, _ = self.make_org_admin(other["id"])
        self.assertEqual(self.client.post(URL + "/preview", json=body, headers=other_admin).status_code, 404)

    def test_list_mine_names_the_organization(self):
        org, admin_headers, _, _ = self.org_fixture(credit_minor=0)
        body = {"buyer_kind": "organization", "organization_id": org["id"], "occasion": "staff",
                "lines": [{"title": "قلم آزمایشی (TEST)", "quantity": 5}]}
        r = self.client.post(URL, json=body, headers={**admin_headers, "Idempotency-Key": "sheet-org-0001"})
        self.assertEqual(r.status_code, 201, r.get_json())
        mine = self.client.get(URL, headers=admin_headers).get_json()["items"]
        self.assertEqual((mine[0]["buyer_kind"], mine[0]["organization_id"]), ("organization", org["id"]))
