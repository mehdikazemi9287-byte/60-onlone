"""Stitch wave 3 — read-only general ledger / treasury API (screen 68).

Synthetic test fixtures only: every ledger row below is posted inside the throwaway
test database with a ``TEST-W3-`` reference; nothing here is runtime business data.
"""
from __future__ import annotations

import uuid

from app.services.ledger_service import Entry, ensure_accounts, post_transaction
from tests.base import AppTestCase

BASE = "/api/v1/admin/ledger"
ENDPOINTS = ("/accounts", "/summary", "/trial-balance", "/trial-balance.csv", "/journal", "/supplier-payables")


class LedgerApiTests(AppTestCase):
    def staff(self, *roles: str) -> dict:
        email, password, r = self.register(f"st{uuid.uuid4().hex[:8]}@example.com")
        uid = r.get_json()["user"]["id"]
        with self.db.write_transaction() as conn:
            conn.execute("UPDATE users SET role='employee' WHERE id=?", (uid,))
            for role in roles:
                conn.execute("INSERT INTO staff_role_assignments (user_id, role, reason) VALUES (?,?, 'synthetic test')", (uid, role))
        return {"Authorization": f"Bearer {self.login(email, password)}"}

    def post(self, ref: str, entries: list[Entry]) -> int:
        with self.db.write_transaction() as conn:
            return post_transaction(conn, reference=ref, description="[TEST ONLY] " + ref, entries=entries)

    def post_dated(self, ref: str, created_at: str, entries: list[tuple[str, str, int]]) -> None:
        """Synthetic back-dated transaction (INSERT only; the ledger stays append-only)."""
        with self.db.write_transaction() as conn:
            ensure_accounts(conn)
            tx = conn.execute("INSERT INTO ledger_transactions (reference, description, created_at) VALUES (?,?,?)",
                              (ref, "[TEST ONLY] dated", created_at)).lastrowid
            for code, direction, amount in entries:
                aid = conn.execute("SELECT id FROM ledger_accounts WHERE code=?", (code,)).fetchone()["id"]
                conn.execute("INSERT INTO ledger_entries (transaction_id, account_id, direction, amount_minor, currency, created_at) "
                             "VALUES (?,?,?,?, 'IRR', ?)", (tx, aid, direction, amount, created_at))

    def seed(self) -> None:
        self.post("TEST-W3-SALE-1", [Entry("1010", "debit", 1_100_000), Entry("4010", "credit", 1_000_000),
                                      Entry("2010", "credit", 100_000)])
        self.post("TEST-W3-REFUND-1", [Entry("4010", "debit", 250_000), Entry("2060", "credit", 250_000)])
        self.post_dated("TEST-W3-OLD-1", "2020-01-15 10:00:00", [("1010", "debit", 55_000), ("4020", "credit", 55_000)])

    def test_trial_balance_balances_and_derived_balances(self):
        self.seed()
        admin = self.admin_headers()
        tb = self.client.get(BASE + "/trial-balance", headers=admin)
        self.assertEqual(tb.status_code, 200, tb.get_json())
        body = tb.get_json()
        self.assertTrue(body["balanced"])
        irr = [t for t in body["totals"] if t["currency"] == "IRR"][0]
        self.assertEqual(irr["debit_minor"], irr["credit_minor"])
        self.assertIsInstance(irr["debit_minor"], str)  # integers serialised as strings
        d, c = self.trial_balance()
        self.assertEqual(int(irr["debit_minor"]), d)
        self.assertEqual(d, c)

        summary = self.client.get(BASE + "/summary", headers=admin).get_json()
        vat = summary["vat_payable"]["balances"][0]
        self.assertEqual((summary["vat_payable"]["code"], vat["balance_minor"]), ("2010", "100000"))
        self.assertEqual(summary["customer_refundable"]["balances"][0]["balance_minor"], "250000")
        self.assertTrue(summary["balanced"])

        accounts = {a["code"]: a for a in self.client.get(BASE + "/accounts", headers=admin).get_json()["items"]}
        self.assertEqual(accounts["1010"]["balances"][0]["balance_minor"], "1155000")  # asset: debit-positive
        self.assertEqual(accounts["4010"]["balances"][0]["balance_minor"], "750000")   # revenue: credit-positive
        self.assertEqual(accounts["1010"]["normal_side"], "debit")

    def test_date_range_filters_whole_transactions(self):
        self.seed()
        admin = self.admin_headers()
        old = self.client.get(BASE + "/trial-balance?from=2020-01-01&to=2020-01-31", headers=admin).get_json()
        self.assertEqual(old["transaction_count"], 1)
        self.assertEqual(old["totals"], [{"currency": "IRR", "debit_minor": "55000", "credit_minor": "55000", "balanced": True}])
        # Persian digits are normalised, not stripped.
        fa = self.client.get(BASE + "/trial-balance?from=۲۰۲۰-۰۱-۰۱&to=۲۰۲۰-۰۱-۳۱", headers=admin).get_json()
        self.assertEqual(fa["totals"], old["totals"])
        # Closing balance at range end only includes entries up to that end.
        row = [r for r in old["rows"] if r["code"] == "1010"][0]
        self.assertEqual(row["closing_balance_minor"], "55000")
        self.assertEqual(self.client.get(BASE + "/trial-balance?from=2021-01-01&to=2020-01-01", headers=admin).status_code, 422)
        self.assertEqual(self.client.get(BASE + "/trial-balance?from=2020-13-01", headers=admin).status_code, 422)
        self.assertEqual(self.client.get(BASE + "/trial-balance?from=yesterday", headers=admin).status_code, 422)

    def test_journal_pagination_and_filters(self):
        self.seed()
        admin = self.admin_headers()
        j = self.client.get(BASE + "/journal", headers=admin).get_json()
        refs = [t["reference"] for t in j["items"]]
        self.assertIn("TEST-W3-SALE-1", refs)
        sale = [t for t in j["items"] if t["reference"] == "TEST-W3-SALE-1"][0]
        self.assertEqual(len(sale["entries"]), 3)
        self.assertTrue(sale["balanced"])
        self.assertEqual(sale["entries"][0]["direction"], "debit")
        by_acc = self.client.get(BASE + "/journal?account=2060", headers=admin).get_json()
        self.assertEqual([t["reference"] for t in by_acc["items"]], ["TEST-W3-REFUND-1"])
        by_ref = self.client.get(BASE + "/journal?reference=OLD", headers=admin).get_json()
        self.assertEqual([t["reference"] for t in by_ref["items"]], ["TEST-W3-OLD-1"])
        # LIKE wildcards are escaped: a bare % matches nothing literal.
        self.assertEqual(self.client.get(BASE + "/journal?reference=%25", headers=admin).get_json()["total"], 0)
        dated = self.client.get(BASE + "/journal?from=2020-01-01&to=2020-12-31", headers=admin).get_json()
        self.assertEqual(dated["total"], 1)
        for i in range(30):
            self.post(f"TEST-W3-BULK-{i}", [Entry("1010", "debit", 10 + i), Entry("4010", "credit", 10 + i)])
        p1 = self.client.get(BASE + "/journal", headers=admin).get_json()
        p2 = self.client.get(BASE + "/journal?page=2", headers=admin).get_json()
        self.assertEqual((p1["page_size"], len(p1["items"])), (25, 25))
        self.assertEqual(p1["total"], p2["total"])
        self.assertFalse({t["id"] for t in p1["items"]} & {t["id"] for t in p2["items"]})
        self.assertEqual(self.client.get(BASE + "/journal?page=0", headers=admin).status_code, 422)
        self.assertEqual(self.client.get(BASE + "/journal?account=1'--", headers=admin).status_code, 422)

    def test_read_only_no_writes(self):
        self.seed()
        admin = self.admin_headers()

        def counts():
            with self.db.read_transaction() as conn:
                return tuple(conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
                             for t in ("ledger_accounts", "ledger_transactions", "ledger_entries", "audit_logs"))
        before = counts()
        for ep in ENDPOINTS:
            self.assertEqual(self.client.get(BASE + ep, headers=admin).status_code, 200, ep)
            self.assertEqual(self.client.post(BASE + ep, json={}, headers=admin).status_code, 405, ep)
        self.assertEqual(counts(), before)

    def test_csv_export_neutralises_formulas(self):
        with self.db.write_transaction() as conn:
            conn.execute("INSERT INTO ledger_accounts (code, name_fa, type) VALUES ('9990', '=HYPERLINK(\"x\")', 'expense')")
        self.post("TEST-W3-CSV", [Entry("9990", "debit", 700), Entry("1010", "credit", 700)])
        r = self.client.get(BASE + "/trial-balance.csv", headers=self.admin_headers())
        self.assertEqual(r.status_code, 200)
        self.assertIn("text/csv", r.headers["Content-Type"])
        text = r.get_data(as_text=True)
        self.assertIn("'=HYPERLINK", text)
        self.assertNotIn(',=HYPERLINK', text)
        self.assertIn("TOTAL,,,IRR,700,700,balanced", text)

    def test_role_checks(self):
        self.seed()
        _, customer = self.new_customer()
        _org, org_admin, _, employee = self.org_fixture()
        marketing = self.staff("marketing")
        support = self.staff("support")
        finance = self.staff("finance")
        plain_employee = self.staff()
        for ep in ENDPOINTS:
            self.assertEqual(self.client.get(BASE + ep).status_code, 401, ep)
            for who in (customer, org_admin, marketing, support, plain_employee):
                self.assertIn(self.client.get(BASE + ep, headers=who).status_code, (403, 404), ep)
            r = self.client.get(BASE + ep, headers=finance)
            self.assertEqual(r.status_code, 200, (ep, r.get_data(as_text=True)[:200]))
        # Org employee (users.role employee, no staff role) sees nothing.
        for ep in ENDPOINTS:
            self.assertIn(self.client.get(BASE + ep, headers=employee["headers"]).status_code, (403, 404), ep)
        # Finance staff must not be able to write through other admin areas by way of this rule.
        self.assertIn(self.client.get("/api/v1/admin/users", headers=finance).status_code, (403, 404))

    def test_supplier_payables_summary(self):
        admin = self.admin_headers()
        body = self.client.get(BASE + "/supplier-payables", headers=admin).get_json()
        self.assertEqual(body["money_definition"], "gross_supplier_payable_before_commission")
        self.assertEqual(set(body["totals"]), {"unbatched_minor", "in_batch_minor", "settled_minor", "total_gross_minor"})
        for v in body["totals"].values():
            self.assertTrue(v.isdigit())
