"""Personal wallet «کیف پول ۶۰آنلاین» (D-2026-12-08-2, migration 0095).

TEST FIXTURES ONLY: every customer, amount, Sheba and bank name here is synthetic and lives in a throwaway
SQLite database created per test (tests/base.py). Nothing here is business data.
"""
from __future__ import annotations

import dataclasses
import threading
import uuid

from app.adapters.payment import registry as payment_registry
from app.adapters.payment.sepehr import SepehrPaymentProvider
from app.main import create_app
from app.services import ledger_service, wallet_service
from tests.base import AppTestCase
from tests.test_sepehr_payment import TERMINAL, FakeSepehr

PAPER = "office-paper-a4-carton"


def make_sheba(bban22: str) -> str:
    """Synthetic test IBAN with a correct ISO 13616 check (not a real account)."""
    numeric = "".join(str(int(c, 36)) for c in bban22 + "IR00")
    check = 98 - int(numeric) % 97
    return f"IR{check:02d}{bban22}"


class WalletBase(AppTestCase):
    def setUp(self):
        super().setUp()
        _, self.headers = self.new_customer()

    def uid(self, headers=None) -> int:
        return self.client.get("/api/v1/auth/me", headers=headers or self.headers).get_json()["user"]["id"]

    def topup(self, amount: int, key: str | None = None, headers=None):
        return self.client.post("/api/v1/me/wallet/topups", json={"amount_minor": amount},
                                headers={**(headers or self.headers), "Idempotency-Key": key or uuid.uuid4().hex})

    def wallet(self, headers=None) -> dict:
        r = self.client.get("/api/v1/me/wallet", headers=headers or self.headers)
        self.assertEqual(r.status_code, 200, r.get_json())
        return r.get_json()

    def fill_cart(self, qty: int = 1) -> dict:
        p = self.product(PAPER)
        self.set_stock(p["id"], 50)
        self.assertEqual(self.add_to_cart(self.headers, p["id"], qty).status_code, 201)
        return p

    def pay(self, key: str | None = None, **body):
        return self.client.post("/api/v1/checkout", json={"shipping_address": self.DEFAULT_ADDRESS, **body},
                                headers={**self.headers, "Idempotency-Key": key or uuid.uuid4().hex})

    def cart_total(self) -> int:
        return self.quote(self.headers)["cart"]["total_minor"]

    def assert_books_balanced(self):
        d, c = self.trial_balance()
        self.assertEqual(d, c)
        with self.db.read_transaction() as conn:
            rec = wallet_service.reconcile(conn)
        self.assertTrue(rec["balanced"], rec)

    def gl(self, code: str) -> int:
        with self.db.read_transaction() as conn:
            return ledger_service.account_balance_minor(conn, code)


class WalletTopupMockTest(WalletBase):
    def test_balance_starts_at_zero(self):
        w = self.wallet()
        self.assertEqual((w["balance_minor"], w["transactions"]["items"]), (0, []))

    def test_topup_credits_wallet_and_posts_balanced_ledger(self):
        r = self.topup(1_000_000)
        self.assertEqual(r.status_code, 201, r.get_json())
        self.assertEqual(r.get_json()["topup"]["status"], "paid")
        w = self.wallet()
        self.assertEqual(w["balance_minor"], 1_000_000)
        self.assertEqual(w["transactions"]["items"][0]["entry_type"], "topup")
        self.assertEqual(self.gl("2070"), 1_000_000)
        self.assert_books_balanced()

    def test_topup_replay_is_idempotent_and_key_reuse_refused(self):
        self.assertEqual(self.topup(500_000, key="t-1").status_code, 201)
        self.assertEqual(self.topup(500_000, key="t-1").status_code, 201)
        self.assertEqual(self.wallet()["balance_minor"], 500_000)
        r = self.topup(600_000, key="t-1")
        self.assertEqual((r.status_code, r.get_json()["error"]["code"]), (409, "idempotency_key_reuse"))

    def test_declined_topup_credits_nothing(self):
        r = self.topup(1_000_013)  # mock declines amounts ending in 13
        self.assertEqual(r.status_code, 402, r.get_json())
        self.assertEqual(self.wallet()["balance_minor"], 0)
        self.assert_books_balanced()

    def test_topup_out_of_range_and_bad_amount(self):
        self.assertEqual(self.topup(10).status_code, 422)
        r = self.client.post("/api/v1/me/wallet/topups", json={"amount_minor": "1000000"},
                             headers={**self.headers, "Idempotency-Key": "x"})
        self.assertEqual(r.status_code, 422)

    def test_wallet_entries_are_append_only(self):
        self.topup(200_000)
        import sqlite3
        with self.assertRaises(sqlite3.DatabaseError):
            with self.db.write_transaction() as conn:
                conn.execute("UPDATE wallet_entries SET amount_minor = 1")
        with self.assertRaises(sqlite3.DatabaseError):
            with self.db.write_transaction() as conn:
                conn.execute("DELETE FROM wallet_entries")
        self.assertEqual(self.wallet()["balance_minor"], 200_000)


class WalletTopupGatewayTest(WalletBase):
    """Sepehr redirect gateway with a fake bank: only a verified callback credits the wallet."""

    def setUp(self):
        super().setUp()
        self.settings = dataclasses.replace(self.settings, payment_provider="sepehr", sepehr_terminal_id=TERMINAL,
                                            public_base_url="https://60online.test")
        self.app = create_app(self.settings, self.db)
        self.client = self.app.test_client()
        self.bank = FakeSepehr()
        payment_registry.register(SepehrPaymentProvider(TERMINAL, http_post=self.bank))

    def start(self, amount=2_000_000):
        r = self.topup(amount)
        self.assertEqual(r.status_code, 202, r.get_json())
        body = r.get_json()
        self.assertEqual(body["topup"]["status"], "redirected")
        get_token = [p for op, p in self.bank.calls if op == "GetToken"][-1]
        self.assertTrue(get_token["callbackURL"].endswith("/api/v1/payments/sepehr/wallet-callback"))
        self.assertGreater(get_token["InvoiceID"], wallet_service.TOPUP_INVOICE_OFFSET)
        return body, get_token["InvoiceID"]

    def callback(self, invoice, *, amount=None, respcode="0", receipt="RCPT-W1"):
        return self.client.post("/api/v1/payments/sepehr/wallet-callback", data={
            "respcode": respcode, "respmsg": "t", "amount": str(self.bank.paid_amount if amount is None else amount),
            "invoiceid": str(invoice), "terminalid": TERMINAL, "digitalreceipt": receipt, "tracenumber": "1"})

    def test_verified_callback_credits_once(self):
        _, invoice = self.start()
        self.assertEqual(self.wallet()["balance_minor"], 0)  # nothing before the bank confirms
        r = self.callback(invoice)
        self.assertEqual(r.status_code, 303)
        self.assertIn("topup=success", r.headers["Location"])
        self.assertIn("Advice", self.bank.ops())
        self.assertEqual(self.wallet()["balance_minor"], 2_000_000)
        self.callback(invoice)  # browser refresh / replay
        self.assertEqual(self.wallet()["balance_minor"], 2_000_000)
        self.assert_books_balanced()

    def test_forged_amount_callback_credits_nothing_and_is_rolled_back(self):
        _, invoice = self.start()
        r = self.callback(invoice, amount=99_000_000)
        self.assertIn("topup=failed", r.headers["Location"])
        self.assertNotIn("Advice", self.bank.ops())
        self.assertIn("Rollback", self.bank.ops())
        self.assertEqual(self.wallet()["balance_minor"], 0)

    def test_failed_advice_credits_nothing(self):
        _, invoice = self.start()
        self.bank.advice_response = {"Status": "Failed", "ReturnId": -1, "Message": "x"}
        r = self.callback(invoice)
        self.assertIn("topup=failed", r.headers["Location"])
        self.assertEqual(self.wallet()["balance_minor"], 0)

    def test_unknown_invoice_and_checkout_range_never_credit(self):
        self.start()
        r = self.callback(wallet_service.TOPUP_INVOICE_OFFSET + 999)
        self.assertIn("reason=unknown_payment", r.headers["Location"])
        r = self.callback(5)  # a checkout invoice id is never read as a top-up
        self.assertIn("reason=unknown_payment", r.headers["Location"])
        self.assertEqual(self.wallet()["balance_minor"], 0)

    def test_receipt_reuse_refused(self):
        _, inv1 = self.start()
        self.callback(inv1, receipt="RCPT-SAME")
        _, inv2 = self.start()
        r = self.callback(inv2, receipt="RCPT-SAME")
        self.assertIn("reason=payment_reused", r.headers["Location"])
        self.assertEqual(self.wallet()["balance_minor"], 2_000_000)

    def test_declined_respcode_credits_nothing(self):
        _, invoice = self.start()
        r = self.callback(invoice, respcode="-1")
        self.assertIn("topup=failed", r.headers["Location"])
        self.assertEqual(self.wallet()["balance_minor"], 0)


class WalletCheckoutTest(WalletBase):
    def test_full_payment_from_wallet(self):
        self.topup(100_000_000)
        self.fill_cart()
        total = self.cart_total()
        r = self.pay(use_wallet=True)
        self.assertEqual(r.status_code, 201, r.get_json())
        order = r.get_json()["order"]
        self.assertEqual(order["wallet_minor"], total)
        self.assertEqual(order["status"], "paid")
        self.assertEqual(self.wallet()["balance_minor"], 100_000_000 - total)
        with self.db.read_transaction() as conn:
            self.assertIsNone(conn.execute("SELECT 1 FROM payments WHERE order_id=?", (order["id"],)).fetchone())
        self.assertEqual(self.gl("2070"), 100_000_000 - total)
        self.assert_books_balanced()
        tx = self.wallet()["transactions"]["items"][0]
        self.assertEqual((tx["entry_type"], tx["order_number"]), ("order_payment", order["order_number"]))

    def test_partial_payment_wallet_then_card(self):
        self.topup(100_000)
        self.fill_cart()
        total = self.cart_total()
        self.assertGreater(total, 100_000)
        r = self.pay(use_wallet=True)
        self.assertEqual(r.status_code, 201, r.get_json())
        order = r.get_json()["order"]
        self.assertEqual(order["wallet_minor"], 100_000)
        with self.db.read_transaction() as conn:
            paid = conn.execute("SELECT amount_minor FROM payments WHERE order_id=?", (order["id"],)).fetchone()[0]
        self.assertEqual(paid, total - 100_000)
        self.assertEqual(self.wallet()["balance_minor"], 0)
        self.assert_books_balanced()

    def test_wallet_amount_cap(self):
        self.topup(10_000_000)
        self.fill_cart()
        r = self.pay(use_wallet=True, wallet_amount_minor=250_000)
        self.assertEqual(r.status_code, 201, r.get_json())
        self.assertEqual(r.get_json()["order"]["wallet_minor"], 250_000)
        self.assertEqual(self.wallet()["balance_minor"], 10_000_000 - 250_000)

    def test_insufficient_balance_refused_without_side_effects(self):
        p = self.fill_cart()
        before = self.stock_by_slug(PAPER)
        r = self.pay(use_wallet=True)
        self.assertEqual((r.status_code, r.get_json()["error"]["code"]), (409, "wallet_insufficient_balance"))
        self.assertEqual(self.stock_by_slug(PAPER), before)
        with self.db.read_transaction() as conn:
            self.assertIsNone(conn.execute("SELECT 1 FROM orders").fetchone())
        self.assertEqual(p["slug"], PAPER)

    def test_double_submit_charges_wallet_once(self):
        self.topup(100_000_000)
        self.fill_cart()
        a = self.pay(key="same-key", use_wallet=True)
        b = self.pay(key="same-key", use_wallet=True)
        self.assertEqual((a.status_code, b.status_code), (201, 201))
        self.assertEqual(a.get_json()["order"]["id"], b.get_json()["order"]["id"])
        self.assertEqual(self.wallet()["balance_minor"], 100_000_000 - a.get_json()["order"]["total_minor"])

    def test_declined_card_share_releases_wallet_hold(self):
        self.topup(100_000_000)
        self.fill_cart()
        total = self.cart_total()
        cap = total - 10_013  # card share ends in 13 → mock declines
        self.assertGreater(cap, 0)
        r = self.pay(use_wallet=True, wallet_amount_minor=cap)
        self.assertEqual(r.status_code, 402, r.get_json())
        self.assertEqual(self.wallet()["balance_minor"], 100_000_000)
        self.assert_books_balanced()

    def test_wallet_not_allowed_in_staff_mode_or_with_welfare(self):
        self.topup(1_000_000)
        self.fill_cart()
        r = self.pay(use_wallet=True, use_welfare=True)  # welfare is staff-mode only; either guard refuses it
        self.assertEqual(r.status_code, 422, r.get_json())
        self.assertIn(r.get_json()["error"]["code"], ("wallet_funding_conflict", "welfare_not_in_mode"))
        r = self.pay(use_wallet=True, shopping_mode="staff")
        self.assertEqual(r.status_code, 422, r.get_json())
        self.assertEqual(r.get_json()["error"]["code"], "wallet_not_in_mode")

    def test_concurrent_spends_never_go_negative(self):
        self.topup(1_000_000)
        uid = self.uid()
        results: list[str] = []

        def spend(i: int):
            try:
                with self.db.write_transaction() as conn:
                    wallet_service.post_entry(conn, user_id=uid, entry_type="order_payment", amount_minor=1_000_000,
                                              idempotency_key=f"race:{i}")
                results.append("ok")
            except Exception as exc:  # noqa: BLE001
                results.append(getattr(exc, "code", type(exc).__name__))

        threads = [threading.Thread(target=spend, args=(i,)) for i in range(4)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(results.count("ok"), 1, results)
        with self.db.read_transaction() as conn:
            self.assertEqual(wallet_service.balance(conn, uid), 0)


class WalletRefundTest(WalletBase):
    def test_cancel_wallet_paid_order_returns_money_to_wallet(self):
        self.topup(100_000_000)
        self.fill_cart()
        order = self.pay(use_wallet=True).get_json()["order"]
        r = self.client.post(f"/api/v1/orders/{order['order_number']}/cancel", json={}, headers=self.headers)
        self.assertEqual(r.status_code, 201, r.get_json())
        c = r.get_json()["cancellation"]
        self.assertEqual((c["wallet_restored_minor"], c["card_refund_minor"]), (order["total_minor"], 0))
        self.assertEqual(self.wallet()["balance_minor"], 100_000_000)
        self.assertEqual(self.gl("2070"), 100_000_000)
        again = self.client.post(f"/api/v1/orders/{order['order_number']}/cancel", json={}, headers=self.headers)
        self.assertEqual(again.status_code, 200)
        self.assertEqual(self.wallet()["balance_minor"], 100_000_000)
        self.assert_books_balanced()

    def test_card_share_refund_paid_to_wallet_by_finance(self):
        self.topup(100_000)
        self.fill_cart()
        order = self.pay(use_wallet=True).get_json()["order"]
        c = self.client.post(f"/api/v1/orders/{order['order_number']}/cancel", json={},
                             headers=self.headers).get_json()["cancellation"]
        self.assertEqual(self.wallet()["balance_minor"], 100_000)  # wallet share back at once
        refund_id = c["refunds"][0]["id"]
        admin = self.admin_headers()
        r = self.client.post(f"/api/v1/admin/order-refunds/{refund_id}/pay-to-wallet", headers=admin)
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertEqual(r.get_json()["refund"]["status"], "paid")
        self.assertEqual(self.wallet()["balance_minor"], order["total_minor"])
        self.client.post(f"/api/v1/admin/order-refunds/{refund_id}/pay-to-wallet", headers=admin)
        self.assertEqual(self.wallet()["balance_minor"], order["total_minor"])
        self.assertEqual(self.gl("2060"), 0)
        self.assert_books_balanced()
        # a customer cannot trigger it
        self.assertEqual(self.client.post(f"/api/v1/admin/order-refunds/{refund_id}/pay-to-wallet",
                                          headers=self.headers).status_code, 403)

    def test_return_refund_to_wallet(self):
        self.fill_cart()
        order = self.pay().get_json()["order"]
        with self.db.write_transaction() as c:
            rid = c.execute("INSERT INTO order_return_requests (order_id, user_id, items_json, reason, status) "
                            "SELECT id, user_id, '[]', 'آزمایشی', 'refund_pending' FROM orders WHERE id=?",
                            (order["id"],)).lastrowid
        admin = self.admin_headers()
        r = self.client.post(f"/api/v1/admin/returns/{rid}/refund", headers=admin,
                             json={"amount_minor": 300_000, "destination": "wallet"})
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertEqual(self.wallet()["balance_minor"], 300_000)
        with self.db.read_transaction() as c:
            row = c.execute("SELECT status, wallet_refund_minor, refund_reference FROM order_return_requests WHERE id=?",
                            (rid,)).fetchone()
        self.assertEqual((row[0], row[1], row[2]), ("refunded", 300_000, f"wallet:return:{rid}"))
        self.assert_books_balanced()


class BankAccountTest(WalletBase):
    SHEBA = make_sheba("012" + "0" * 7 + "123456789012")

    def add(self, headers=None, **data):
        return self.client.post("/api/v1/me/bank-accounts", json=data, headers=headers or self.headers)

    def test_sheba_checksum_validation(self):
        self.assertTrue(wallet_service.sheba_is_valid(self.SHEBA))
        bad = self.SHEBA[:-1] + str((int(self.SHEBA[-1]) + 1) % 10)
        self.assertFalse(wallet_service.sheba_is_valid(bad))
        self.assertFalse(wallet_service.sheba_is_valid("IR12345"))
        r = self.add(bank_name="بانک آزمایشی", holder_name="کاربر آزمایشی", sheba=bad)
        self.assertEqual(r.status_code, 422)
        self.assertIn("sheba", r.get_json()["error"]["details"])
        # Persian digits and spaces are accepted
        fa = self.SHEBA[:2] + self.SHEBA[2:].translate(str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹"))
        r = self.add(bank_name="بانک آزمایشی", holder_name="کاربر آزمایشی", sheba=fa[:6] + " " + fa[6:])
        self.assertEqual(r.status_code, 201, r.get_json())

    def test_card_is_masked_and_full_number_never_stored(self):
        r = self.add(bank_name="بانک آزمایشی", holder_name="کاربر آزمایشی", card_last4="6037991234567890")
        self.assertEqual(r.status_code, 422)
        self.assertIn("card_last4", r.get_json()["error"]["details"])
        r = self.add(bank_name="بانک آزمایشی", holder_name="کاربر آزمایشی", card_last4="4581", sheba=self.SHEBA)
        self.assertEqual(r.status_code, 201, r.get_json())
        acc = r.get_json()["bank_account"]
        self.assertEqual(acc["card_masked"], "•••• 4581")
        self.assertTrue(acc["sheba_masked"].endswith(self.SHEBA[-4:]))
        listing = self.client.get("/api/v1/me/bank-accounts", headers=self.headers).get_data(as_text=True)
        self.assertNotIn(self.SHEBA, listing)
        self.assertNotIn(self.SHEBA[4:20], listing)
        with self.db.read_transaction() as c:
            dump = [tuple(r) for r in c.execute("SELECT * FROM user_bank_accounts")]
        self.assertFalse(any("6037991234567890" in str(v) for row in dump for v in row))

    def test_archive_keeps_row_and_access_control(self):
        acc = self.add(bank_name="بانک آزمایشی", holder_name="کاربر آزمایشی", sheba=self.SHEBA).get_json()["bank_account"]
        _, other = self.new_customer()
        self.assertEqual(self.client.post(f"/api/v1/me/bank-accounts/{acc['id']}/archive", headers=other).status_code, 404)
        self.assertEqual(self.client.post(f"/api/v1/me/bank-accounts/{acc['id']}/default", headers=other).status_code, 404)
        self.assertEqual(self.client.get("/api/v1/me/bank-accounts", headers=other).get_json()["items"], [])
        self.assertEqual(self.client.get("/api/v1/me/wallet").status_code, 401)
        self.assertEqual(self.client.get("/api/v1/admin/wallet/withdrawals", headers=self.headers).status_code, 403)
        r = self.client.post(f"/api/v1/me/bank-accounts/{acc['id']}/archive", headers=self.headers)
        self.assertEqual((r.status_code, r.get_json()["items"]), (200, []))
        with self.db.read_transaction() as c:
            self.assertEqual(c.execute("SELECT status FROM user_bank_accounts WHERE id=?", (acc["id"],)).fetchone()[0],
                             "archived")

    def test_withdrawal_request_hold_reject_and_pay(self):
        self.topup(1_000_000)
        acc = self.add(bank_name="بانک آزمایشی", holder_name="کاربر آزمایشی", sheba=self.SHEBA).get_json()["bank_account"]
        hdr = {**self.headers, "Idempotency-Key": "w-1"}
        too_much = self.client.post("/api/v1/me/wallet/withdrawals", json={"amount_minor": 2_000_000,
                                    "bank_account_id": acc["id"]}, headers={**self.headers, "Idempotency-Key": "w-0"})
        self.assertEqual((too_much.status_code, too_much.get_json()["error"]["code"]), (409, "wallet_insufficient_balance"))
        r = self.client.post("/api/v1/me/wallet/withdrawals", json={"amount_minor": 400_000, "bank_account_id": acc["id"]},
                             headers=hdr)
        self.assertEqual(r.status_code, 201, r.get_json())
        again = self.client.post("/api/v1/me/wallet/withdrawals", json={"amount_minor": 400_000,
                                 "bank_account_id": acc["id"]}, headers=hdr)
        self.assertEqual(again.status_code, 200)
        self.assertEqual(self.wallet()["balance_minor"], 600_000)
        wid = r.get_json()["withdrawal"]["id"]
        self.assertNotIn(self.SHEBA, r.get_data(as_text=True))  # customer sees it masked
        admin = self.admin_headers()
        items = self.client.get("/api/v1/admin/wallet/withdrawals?status=pending_finance", headers=admin).get_json()["items"]
        self.assertEqual(items[0]["bank_account"]["sheba"], self.SHEBA)  # finance needs the full Sheba
        rej = self.client.post(f"/api/v1/admin/wallet/withdrawals/{wid}/decide", headers=admin,
                               json={"action": "reject", "note": "آزمایشی"})
        self.assertEqual(rej.status_code, 200, rej.get_json())
        self.assertEqual(self.wallet()["balance_minor"], 1_000_000)
        r2 = self.client.post("/api/v1/me/wallet/withdrawals", json={"amount_minor": 300_000,
                              "bank_account_id": acc["id"]}, headers={**self.headers, "Idempotency-Key": "w-2"})
        paid = self.client.post(f"/api/v1/admin/wallet/withdrawals/{r2.get_json()['withdrawal']['id']}/decide",
                                headers=admin, json={"action": "mark_paid", "bank_reference": "TEST-REF-1"})
        self.assertEqual(paid.get_json()["withdrawal"]["status"], "paid")
        self.assertEqual(self.wallet()["balance_minor"], 700_000)
        self.assertEqual(self.gl("2071"), 0)
        self.assert_books_balanced()
