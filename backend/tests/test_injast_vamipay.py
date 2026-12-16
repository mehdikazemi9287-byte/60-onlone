"""Injast («پرداخت با اینجاست») and Vamipay («پرداخت اقساطی با وامی‌پی») on the external-credit redirect contract.

The lender below is a fake transport used ONLY in these tests (no network, no real merchant data).
"""
from __future__ import annotations

import dataclasses

from app.adapters.payment import registry as payment_registry
from app.adapters.payment.external_credit import ExternalCreditProvider, enabled_from_env
from app.adapters.payment.sepehr import to_rial
from app.main import create_app
from tests.base import AppTestCase


class FakeLender:
    """Test-only stand-in for the provider's merchant API."""

    def __init__(self, token):
        self.token, self.calls, self.approved, self.paid = token, [], True, None

    def __call__(self, url, body, headers):
        op = url.rsplit("/", 1)[-1]
        self.calls.append((op, body, headers))
        if op == "init":
            self.paid = body["amount"]
            return {"token": self.token, "redirect_url": f"https://lender.test/pay/{self.token}"}
        if op == "verify":
            return {"status": "approved" if self.approved else "declined", "amount": self.paid, "reference": "R-" + self.token}
        return {"ok": True}


FULL_ENV = {
    "INJAST_ENABLED": "1", "INJAST_API_BASE": "https://injast.example", "INJAST_MERCHANT_ID": "m", "INJAST_API_KEY": "k",
    "VAMIPAY_ENABLED": "1", "VAMIPAY_API_BASE": "https://vamipay.example", "VAMIPAY_MERCHANT_ID": "m", "VAMIPAY_API_KEY": "k",
}


class FlagTest(AppTestCase):
    def test_off_by_default_and_each_flag_is_separate(self):
        self.assertEqual(enabled_from_env({}), [])
        creds_only = {k: v for k, v in FULL_ENV.items() if not k.endswith("_ENABLED")}
        self.assertEqual(enabled_from_env(creds_only), [])  # credentials alone never switch it on
        # Listing in EXTERNAL_CREDIT_PROVIDERS is not enough either: the own flag is required.
        self.assertEqual(enabled_from_env({**creds_only, "EXTERNAL_CREDIT_PROVIDERS": "injast,vamipay"}), [])
        self.assertEqual([p.name for p in enabled_from_env({**FULL_ENV, "VAMIPAY_ENABLED": "0"})], ["injast"])
        self.assertEqual(sorted(p.name for p in enabled_from_env(FULL_ENV)), ["injast", "vamipay"])

    def test_incomplete_or_insecure_config_stays_off(self):
        self.assertEqual([p.name for p in enabled_from_env({**FULL_ENV, "INJAST_API_KEY": ""})], ["vamipay"])
        self.assertEqual([p.name for p in enabled_from_env({**FULL_ENV, "VAMIPAY_API_BASE": "http://insecure"})], ["injast"])

    def test_options_hidden_when_not_configured(self):
        opts = self.client.get("/api/v1/checkout/payment-options").get_json()["options"]
        self.assertFalse({"injast", "vamipay"} & {o["provider"] for o in opts})


class _CheckoutBase(AppTestCase):
    PROVIDER = "injast"

    def setUp(self):
        super().setUp()
        self.settings = dataclasses.replace(self.settings, public_base_url="https://60online.test")
        self.app = create_app(self.settings, self.db)
        self.client = self.app.test_client()
        self.lender = FakeLender(f"{self.PROVIDER}-tok")
        payment_registry.register(ExternalCreditProvider(self.PROVIDER, api_base="https://lender.test/api",
                                                         merchant_id="M1", api_key="k", transport=self.lender))
        self.app.extensions["external_credit_providers"] = [self.PROVIDER]
        _, self.headers = self.new_customer()
        kettle = self.product("appliance-kettle-2l")
        self.assertEqual(self.add_to_cart(self.headers, kettle["id"], 1).status_code, 201)

    def tearDown(self):
        payment_registry.reset_for_tests()
        super().tearDown()

    def _start(self, key="k-1", **extra):
        return self.client.post("/api/v1/checkout", json={"shipping_address": self.DEFAULT_ADDRESS,
                                                          "payment_provider": self.PROVIDER, **extra},
                                headers={**self.headers, "Idempotency-Key": key})

    def _count(self, sql, *args):
        with self.db.read_transaction() as conn:
            return conn.execute(sql, args).fetchone()[0]

    def _callback(self, intent_id):
        return self.client.post(f"/api/v1/payments/{self.PROVIDER}/callback",
                                data={"invoice_id": str(intent_id), "token": self.lender.token})


class InjastCheckoutTest(_CheckoutBase):
    PROVIDER = "injast"

    def test_option_label_mode_and_full_flow_with_ledger(self):
        opts = {o["provider"]: o for o in self.client.get("/api/v1/checkout/payment-options").get_json()["options"]}
        self.assertEqual(opts["injast"]["label"], "پرداخت با اینجاست")
        self.assertEqual(opts["injast"]["modes"], ["personal"])
        r = self._start()
        self.assertEqual(r.status_code, 202, r.get_json())
        body = r.get_json()
        self.assertEqual(body["payment_redirect"]["url"], "https://lender.test/pay/injast-tok")
        init = self.lender.calls[0][1]
        self.assertEqual(init["amount"], to_rial(body["cash_due_minor"], body["currency"]))
        self.assertEqual(init["callback_url"], "https://60online.test/api/v1/payments/injast/callback")
        self.assertTrue(init["idempotency_key"])
        self.assertEqual(self._count("SELECT COUNT(*) FROM orders"), 0)  # no order before verify
        self.assertEqual(self._callback(body["payment_intent_id"]).status_code, 303)
        self.assertEqual(self._count("SELECT COUNT(*) FROM orders"), 1)
        self.assertEqual(self._count("SELECT COUNT(*) FROM payments WHERE provider = 'injast' AND status = 'captured'"), 1)
        # Double-entry: the order's journal balances (debits == credits).
        self.assertGreater(self._count("SELECT COUNT(*) FROM ledger_entries"), 0)
        self.assertEqual(self._count("SELECT COALESCE(SUM(CASE direction WHEN 'debit' THEN amount_minor ELSE -amount_minor END),0) "
                                    "FROM ledger_entries"), 0)
        self._callback(body["payment_intent_id"])  # browser replay
        self.assertEqual(self._count("SELECT COUNT(*) FROM orders"), 1)
        # Same Idempotency-Key replays, never opens a second purchase at the lender.
        inits = sum(1 for c in self.lender.calls if c[0] == "init")
        self._start()
        self.assertEqual(sum(1 for c in self.lender.calls if c[0] == "init"), inits)

    def test_decline_creates_no_order(self):
        body = self._start().get_json()
        self.lender.approved = False
        self._callback(body["payment_intent_id"])
        self.assertEqual(self._count("SELECT COUNT(*) FROM orders"), 0)


class VamipayCheckoutTest(_CheckoutBase):
    PROVIDER = "vamipay"

    def test_amount_mismatch_reversed_and_no_order(self):
        opts = {o["provider"]: o for o in self.client.get("/api/v1/checkout/payment-options").get_json()["options"]}
        self.assertEqual(opts["vamipay"]["label"], "پرداخت اقساطی با وامی‌پی")
        body = self._start().get_json()
        self.lender.paid -= 1000
        self._callback(body["payment_intent_id"])
        self.assertEqual(self._count("SELECT COUNT(*) FROM orders"), 0)
        self.assertIn("cancel", [c[0] for c in self.lender.calls])

    def test_refused_outside_personal_mode(self):
        r = self._start(key="k-staff", shopping_mode="staff")
        self.assertEqual(r.status_code, 422, r.get_json())
        self.assertEqual(r.get_json()["error"]["code"], "provider_not_in_mode")
        self.assertFalse(any(c[0] == "init" for c in self.lender.calls))
