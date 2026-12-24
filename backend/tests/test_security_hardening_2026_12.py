"""Security hardening (2026-12): gateway reference handling, sample accounts, write serialisation, request id.

All data here is synthetic test data ([TEST]); the gateways are in-process fakes (no network).
"""
from __future__ import annotations

import dataclasses
import hashlib
import os
import sys
import unittest
from pathlib import Path
from unittest import mock
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.adapters.payment import registry as payment_registry  # noqa: E402
from app.adapters.payment.external_credit import ExternalCreditProvider  # noqa: E402
from app.adapters.payment.sepehr import SepehrPaymentProvider  # noqa: E402
from app.core import sample_accounts  # noqa: E402
from app.main import create_app  # noqa: E402
from tests.base import AppTestCase  # noqa: E402
from tests.test_external_credit import FakeLender  # noqa: E402
from tests.test_sepehr_payment import TERMINAL, SepehrTestBase  # noqa: E402


class GatewayReferenceReuseTest(SepehrTestBase):
    """A settled gateway reference is never reversed or accepted for another intent."""

    def _pay_first_order(self) -> str:
        intent_id = self.start(key="sec-a").get_json()["payment_intent_id"]
        res = self.callback(intent_id, receipt="RCPT-SETTLED")
        self.assertTrue(urlparse(res.headers["Location"]).path.startswith("/orders/"))
        self.assertEqual(self.order_count(), 1)
        return intent_id

    def test_unknown_invoice_with_settled_reference_is_not_reversed(self):
        self._pay_first_order()
        self.bank.calls.clear()
        res = self.callback(999_999, receipt="RCPT-SETTLED")
        self.assertEqual(parse_qs(urlparse(res.headers["Location"]).query)["reason"], ["unknown_payment"])
        self.assertNotIn("Rollback", self.bank.ops())

    def test_settled_reference_cannot_pay_another_intent(self):
        self._pay_first_order()
        # Same basket again → second intent with the same amount.
        self.assertEqual(self.add_to_cart(self.headers, self.kettle["id"], 2).status_code, 201)
        second = self.start(key="sec-b").get_json()["payment_intent_id"]
        self.bank.calls.clear()
        res = self.callback(second, receipt="RCPT-SETTLED")
        self.assertEqual(parse_qs(urlparse(res.headers["Location"]).query)["reason"], ["payment_reused"])
        self.assertNotIn("Advice", self.bank.ops())
        self.assertNotIn("Rollback", self.bank.ops())
        self.assertEqual(self.order_count(), 1)
        self.assertEqual(self.intent(second)["status"], "authorized")

    def test_late_callback_with_settled_reference_is_not_reversed(self):
        self._pay_first_order()
        self.assertEqual(self.add_to_cart(self.headers, self.kettle["id"], 2).status_code, 201)
        second = self.start(key="sec-c").get_json()["payment_intent_id"]
        with self.db.write_transaction() as conn:
            conn.execute("UPDATE payment_intents SET status = 'failed' WHERE id = ?", (second,))
        self.bank.calls.clear()
        self.callback(second, receipt="RCPT-SETTLED")
        self.assertNotIn("Rollback", self.bank.ops())

    def test_fresh_reference_for_unknown_invoice_is_still_given_back(self):
        self.callback(888_888, receipt="RCPT-NEVER-ADVISED")
        self.assertIn("Rollback", self.bank.ops())


class ExternalCreditSessionBindingTest(AppTestCase):
    def setUp(self):
        super().setUp()
        self.settings = dataclasses.replace(self.settings, public_base_url="https://60online.test")
        self.app = create_app(self.settings, self.db)
        self.client = self.app.test_client()
        self.lender = FakeLender()
        payment_registry.register(ExternalCreditProvider("tara", api_base="https://lender.test/api", merchant_id="M1",
                                                         api_key="k", transport=self.lender))
        self.app.extensions["external_credit_providers"] = ["tara"]
        _, self.headers = self.new_customer()
        kettle = self.product("appliance-kettle-2l")
        self.assertEqual(self.add_to_cart(self.headers, kettle["id"], 1).status_code, 201)

    def tearDown(self):
        payment_registry.reset_for_tests()
        super().tearDown()

    def test_foreign_token_is_neither_verified_nor_cancelled(self):
        body = self.client.post("/api/v1/checkout", json={"shipping_address": self.DEFAULT_ADDRESS,
                                                          "payment_provider": "tara"},
                                headers={**self.headers, "Idempotency-Key": "sec-x"}).get_json()
        self.lender.calls.clear()
        res = self.client.post("/api/v1/payments/tara/callback",
                               data={"invoice_id": str(body["payment_intent_id"]), "token": "someone-elses-token"})
        self.assertEqual(parse_qs(urlparse(res.headers["Location"]).query)["reason"], ["payment_mismatch"])
        self.assertEqual([c[0] for c in self.lender.calls], [])
        with self.db.read_transaction() as conn:
            status = conn.execute("SELECT status FROM payment_intents WHERE id = ?",
                                  (body["payment_intent_id"],)).fetchone()["status"]
        self.assertEqual(status, "authorized")


class SampleAccountsTest(AppTestCase):
    def test_digests_match_seed_accounts(self):
        from scripts.seed import SUPPLIER_USERS, USERS
        pairs = [(u[0], u[1]) for u in USERS] + [(u[0], u[1]) for u in SUPPLIER_USERS]
        self.assertEqual(
            {hashlib.sha256(f"{e.lower()}|{p}".encode()).hexdigest() for e, p in pairs},
            set(sample_accounts._DIGESTS),
        )
        self.assertFalse(sample_accounts.is_sample_credential("demo@60online.ir", "another-password"))

    def _login(self, email, password):
        return self.client.post("/api/v1/auth/login", json={"email": email, "password": password})

    def test_sample_credentials_work_only_locally(self):
        from scripts.seed import USERS
        email, password = USERS[1][0], USERS[1][1]  # the sample platform admin
        self.assertEqual(self._login(email, password).status_code, 200)  # APP_ENV=test
        for env in ("staging", "production"):
            app = create_app(dataclasses.replace(self.settings, app_env=env), self.db)
            res = app.test_client().post("/api/v1/auth/login", json={"email": email, "password": password})
            self.assertEqual(res.status_code, 401, env)
            self.assertEqual(res.get_json()["error"]["code"], "invalid_credentials")
        # A real account on a shared server is unaffected.
        e2, p2, _ = self.register()
        app = create_app(dataclasses.replace(self.settings, app_env="staging"), self.db)
        self.assertEqual(app.test_client().post("/api/v1/auth/login", json={"email": e2, "password": p2}).status_code, 200)

    def test_seed_script_refuses_shared_servers(self):
        from scripts import seed as seed_script
        for env, allow, expect_seed in (("staging", None, False), ("production", "1", False),
                                        ("staging", "1", True), ("development", None, True)):
            fake = mock.Mock(app_env=env, database_url="sqlite:///unused")
            environ = {} if allow is None else {"ALLOW_SAMPLE_SEED": allow}
            with mock.patch.object(seed_script, "load_settings", return_value=fake), \
                    mock.patch.object(seed_script, "make_backend") as make_backend, \
                    mock.patch.object(seed_script, "seed", return_value={}) as run_seed, \
                    mock.patch.dict(os.environ, environ, clear=False), \
                    mock.patch("builtins.print"):
                if allow is None:
                    os.environ.pop("ALLOW_SAMPLE_SEED", None)
                make_backend.return_value.query_one.return_value = {"n": 0}
                self.assertEqual(seed_script.main(), 0)
                self.assertEqual(run_seed.called, expect_seed, (env, allow))


class RequestIdTest(AppTestCase):
    def test_only_short_token_request_ids_are_echoed(self):
        ok = self.client.get("/api/v1/health", headers={"X-Request-ID": "abc-123"})
        self.assertEqual(ok.headers["X-Request-ID"], "abc-123")
        bad = self.client.get("/api/v1/health", headers={"X-Request-ID": "x" * 500})
        self.assertNotEqual(bad.headers["X-Request-ID"], "x" * 500)
        self.assertLessEqual(len(bad.headers["X-Request-ID"]), 128)


class _FakeCursor:
    rowcount = 0
    description = None
    lastrowid = None

    def __init__(self, log):
        self.log = log

    def fetchall(self):
        return []

    def fetchone(self):
        return None

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def execute(self, sql, params=None):
        self.log.append(("execute", sql))


class _FakePgConn:
    closed = False

    def __init__(self):
        self.log = []

    def cursor(self):
        return _FakeCursor(self.log)

    def commit(self):
        self.log.append(("commit",))

    def rollback(self):
        self.log.append(("rollback",))


class PostgresWriteSerialisationTest(unittest.TestCase):
    def _backend(self):
        import threading
        from app.core.db import PostgreSQLBackend
        backend = PostgreSQLBackend.__new__(PostgreSQLBackend)
        backend._dsn = "postgresql://unused"
        backend._local = threading.local()
        backend._local.conn = _FakePgConn()
        return backend

    def test_write_takes_lock_first_and_nested_use_commits_once(self):
        backend = self._backend()
        log = backend._local.conn.log
        with backend.write_transaction() as conn:
            with backend.write_transaction():
                pass
            with backend.read_transaction():
                pass
            conn.execute("SELECT 1")
        self.assertIn("pg_advisory_xact_lock", log[0][1])
        self.assertEqual([e for e in log if e[0] == "commit"], [("commit",)])
        self.assertEqual(log[-1], ("commit",))

    def test_failure_rolls_back(self):
        backend = self._backend()
        log = backend._local.conn.log
        with self.assertRaises(RuntimeError):
            with backend.write_transaction():
                raise RuntimeError("boom")
        self.assertEqual(log[-1], ("rollback",))
        with backend.write_transaction():
            pass
        self.assertIn("pg_advisory_xact_lock", log[-2][1])  # depth was reset after the failure


if __name__ == "__main__":
    unittest.main()
