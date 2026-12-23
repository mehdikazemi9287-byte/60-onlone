"""Stitch 009–011, 104 — budgets, payment notices, schedule, payroll deduction, bulk-case addresses and proofs."""
import io
import uuid

from tests.base import AppTestCase
from tests.test_review_extras import png


class OrgMoneyTests(AppTestCase):
    def setUp(self):
        super().setUp()
        self.org = self.create_organization()["id"]
        self.boss, self.boss_m = self.make_org_admin(self.org)
        self.admin = self.admin_headers()
        self.emp = self.add_employee(self.org, self.boss)

    def call(self, http, path, h, **body):
        r = getattr(self.client, http)("/api/v1" + path, headers=h, **({"json": body} if http != "get" else {}))
        return r.status_code, r.get_json()

    def contract(self):
        s, r = self.call("post", "/admin/credit-contracts", {**self.admin, "Idempotency-Key": uuid.uuid4().hex}, organization_id=self.org, limit_minor=1_000_000_000, due_days=7)
        self.assertIn(s, (200, 201), r)

    def test_budgets_follow_department_orders_and_move_only_what_is_left(self):
        url = f"/orgs/{self.org}/budgets"
        self.assertEqual(self.call("get", url, self.emp["headers"])[0], 403)
        with self.db.write_transaction() as c:
            c.execute("UPDATE organization_memberships SET department='رفاه' WHERE id=?", (self.emp["id"],))
            uid = c.execute("SELECT user_id FROM organization_memberships WHERE id=?", (self.emp["id"],)).fetchone()[0]
            need = {r[1]: r[2] for r in c.execute("PRAGMA table_info(orders)").fetchall() if r[3] and r[4] is None and r[1] != "id"}
            for n, st in enumerate(("paid", "cancelled")):
                v = {k: (0 if "INT" in t else "x") for k, t in need.items()} | {"order_number": f"BUD-{n}", "user_id": uid, "organization_id": self.org, "status": st, "total_minor": 300, "subtotal_minor": 300, "cash_minor": 300, "placed_at": "2026-05-05T10:00:00Z"}
                c.execute(f"INSERT INTO orders ({','.join(v)}) VALUES ({','.join('?' * len(v))})", list(v.values()))
        put = lambda dep, amt, a="2026-05-01", b="2026-05-31": self.call("put", url, self.boss, department=dep, budget_minor=amt, starts_on=a, ends_on=b, reason="بودجهٔ ماه")
        self.assertEqual(put("رفاه", 1000)[0], 200)
        s, d = put("اداری", 500)
        w, o = (next(x for x in d["items"] if x["department"] == n) for n in ("رفاه", "اداری"))
        self.assertEqual((w["spent_minor"], w["left_minor"]), (300, 700))
        self.assertEqual(put("رفاه", 9, b="2026-06-10")[0], 409)
        mv = lambda amt: self.call("post", url + "/move", self.boss, from_id=w["id"], to_id=o["id"], amount_minor=amt, reason="جابه‌جایی")
        self.assertEqual(mv(701)[1]["error"]["code"], "budget_short")
        d = mv(200)[1]
        self.assertEqual({x["department"]: x["budget_minor"] for x in d["items"]}, {"رفاه": 800, "اداری": 700})

    def test_notice_is_recorded_once_on_the_contract(self):
        url = f"/orgs/{self.org}/payment-notices"
        send = lambda **b: self.call("post", url, self.boss, **({"kind": "transfer", "amount_minor": 5_000_000, "reference": "۱۲۳۴۵۶۷۸", "pay_date": "2026-12-20"} | b))
        self.assertEqual(self.call("post", url, self.emp["headers"], kind="transfer")[0], 403)
        self.assertEqual(send(kind="cheque", reference="123")[0], 422)
        s, d = send(image_base64=png("red"))
        self.assertEqual((s, d["items"][0]["has_image"], d["items"][0]["reference"]), (201, True, "12345678"))
        self.assertEqual(send()[1]["error"]["code"], "duplicate_reference")
        nid = d["items"][0]["id"]
        self.assertTrue(self.call("get", f"/admin/org-payments/{nid}", self.admin)[1]["notice"]["image"].startswith("data:image/webp"))
        decide = lambda n, a, **k: self.call("post", f"/admin/org-payments/{n}/decide", self.admin, action=a, **k)
        self.assertEqual(decide(nid, "settle")[1]["error"]["code"], "no_contract")
        self.contract()
        self.assertEqual(decide(nid, "settle")[0], 200)
        self.assertEqual(decide(nid, "settle")[0], 409)
        with self.db.read_transaction() as c:
            self.assertEqual([tuple(r) for r in c.execute("SELECT amount_minor, external_reference FROM credit_contract_payments")], [(5_000_000, "12345678")])
        cid = send(kind="cheque", reference="1234567890123456")[1]["items"][0]["id"]
        self.assertEqual(decide(cid, "hold")[1]["items"][0]["status"], "held")
        self.assertEqual(decide(cid, "reject")[0], 422)  # a reason is required
        self.assertEqual(decide(cid, "reject", answer="چک برگشت خورد")[0], 200)

    def test_payroll_deduction_gives_credit_once_within_the_cap(self):
        mine, url = f"/me/payroll/{self.org}", f"/orgs/{self.org}/payroll"
        ask = lambda amt, m=3: self.call("post", mine, self.emp["headers"], amount_minor=amt, months=m)
        self.assertEqual(ask(100)[1]["error"]["code"], "payroll_off")
        self.assertEqual(self.call("put", url, self.boss, enabled=True, max_minor=1000, max_months=6)[0], 200)
        self.assertEqual((ask(100, 7)[0], ask(1001)[1]["error"]["code"]), (422, "payroll_cap"))
        did = ask(900)[1]["items"][0]["id"]
        self.assertEqual(ask(200)[1]["error"]["code"], "payroll_cap")
        ok = lambda h, **b: self.call("post", f"{url}/{did}/decide", h, **b)
        self.assertEqual(ok(self.emp["headers"], approve=True)[0], 403)
        s, d = ok(self.boss, approve=True)
        self.assertEqual((s, d["items"][0]["status"]), (200, "approved"), d)
        self.assertEqual(ok(self.boss, approve=True)[0], 409)
        with self.db.read_transaction() as c:
            self.assertEqual([r[0] for r in c.execute("SELECT allocated_minor FROM credit_allocations WHERE membership_id=?", (self.emp["id"],))], [900])
        csv = self.client.get(f"/api/v1{url}.csv", headers=self.boss).get_data(as_text=True)
        self.assertIn(",900,3,300,300,", csv)

    def test_schedule_adds_up_and_freezes_after_a_payment(self):
        with self.db.write_transaction() as c:
            need = {r[1]: r[2] for r in c.execute("PRAGMA table_info(orders)").fetchall() if r[3] and r[4] is None and r[1] != "id"}
            v = {k: (0 if "INT" in t else "x") for k, t in need.items()} | {"order_number": "SCH-1", "user_id": self.boss_m["user_id"], "organization_id": self.org, "status": "paid", "total_minor": 1000, "subtotal_minor": 1000, "cash_minor": 1000}
            c.execute(f"INSERT INTO orders ({','.join(v)}) VALUES ({','.join('?' * len(v))})", list(v.values()))
        u = "/admin/org-payments/schedule/SCH-1"
        put = lambda **s: self.call("put", u, self.admin, steps=s)
        self.assertEqual(put(prepay=300, shipped=300)[0], 422)
        self.assertEqual(put(prepay=300, shipped=300, delivered=400)[0], 200)
        self.assertEqual(self.call("post", u + "/paid", self.admin, step="prepay", reference="998877")[0], 200)
        self.assertEqual(self.call("post", u + "/paid", self.admin, step="prepay", reference="998877")[0], 409)
        self.assertEqual(put(delivered=1000)[0], 409)
        seen = self.call("get", f"/orgs/{self.org}/payment-notices", self.boss)[1]["schedules"][0]
        self.assertEqual([bool(s["paid_at"]) for s in seen["steps"]], [True, False, False])

    def test_bulk_case_addresses_proof_and_payment_wish(self):
        _, h = self.new_customer()
        r = self.client.post("/api/v1/bulk-orders", headers={**h, "Idempotency-Key": uuid.uuid4().hex},
                             json={"buyer_kind": "group", "group_name": "هیئت", "occasion": "iftar", "lines": [{"title": "پک معیشتی", "quantity": 3}]})
        self.assertEqual(r.status_code, 201, r.get_json())
        code = r.get_json()["bulk_order"]["tracking_code"]
        up = lambda text, hh=h: self.client.post(f"/api/v1/bulk-orders/{code}/destinations", headers=hh, data={"file": (io.BytesIO(text.encode()), "a.csv")}, content_type="multipart/form-data")
        head = "گیرنده,موبایل,استان,شهر,نشانی,کد پستی,تعداد\n"
        self.assertEqual(up("گیرنده,شهر\nعلی,قم\n").status_code, 422)
        bad = up(head + "علی رضایی,123,تهران,تهران,خیابان آزادی پلاک ۲,,۲\n")
        self.assertEqual(bad.get_json()["error"]["details"]["invalid"], [{"row": 2, "errors": ["شمارهٔ تماس"]}])
        good = up(head + "علی رضایی,۹۱۲۱۲۳۴۵۶۷,تهران,تهران,خیابان آزادی پلاک ۲,,۲\nمریم,09121234568,قم,قم,بلوار امین پلاک ۵,3714511111,1\n").get_json()
        self.assertEqual((good["destinations_quantity"], good["ordered_quantity"], good["destinations"][0]["phone"]), (3, 3, "09121234567"))
        _, other = self.new_customer()
        self.assertEqual(up(head, other).status_code, 404)
        self.assertNotIn("contract_credit", [o["code"] for o in good["payment_options"]])
        self.assertEqual(self.call("put", f"/bulk-orders/{code}/payment", h, method="contract_credit")[0], 422)
        self.assertEqual(self.call("put", f"/bulk-orders/{code}/payment", h, method="staged")[1]["payment"], "staged")
        s, d = self.call("post", f"/admin/bulk-orders/{code}/proofs", self.admin, title="جلد کاتالوگ", image_base64=png("blue"))
        self.assertEqual(s, 201, d)
        ans = lambda **b: self.call("post", f"/bulk-orders/{code}/proofs/{d['proofs'][0]['id']}/answer", h, **b)
        self.assertEqual(ans(approve=True)[0], 422)
        self.assertEqual(ans(approve=True, signer_name="علی رضایی", signer_title="مدیر")[1]["proofs"][0]["status"], "approved")
        self.assertEqual(ans(approve=False, answer="لوگو بزرگ‌تر")[0], 409)
