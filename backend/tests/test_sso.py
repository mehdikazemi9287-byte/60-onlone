"""ورود مشترک vambi.ir ↔ 60online.ir: one-time code issue + exchange."""
from __future__ import annotations

import hashlib
import os
from unittest import mock
from urllib.parse import parse_qs, urlsplit

from app.services import sso_service
from tests.base import AppTestCase

VAMBI = "https://vambi.ir"
STATE = "s" * 8 + "AbCd_-1234567890"


class SsoTest(AppTestCase):
    def setUp(self):
        super().setUp()
        self._env = mock.patch.dict(os.environ, {"VAMBI_DOMAIN": "vambi.ir"})
        self._env.start()
        os.environ.pop("SSO_ALLOWED_ORIGINS", None)
        self.token, self.h = self.new_customer()

    def tearDown(self):
        self._env.stop()
        super().tearDown()

    def issue(self, origin=VAMBI, state=STATE, headers=None):
        return self.client.post("/api/v1/auth/sso/issue", json={"target_origin": origin, "state": state},
                                headers=self.h if headers is None else headers)

    def code(self, origin=VAMBI, state=STATE):
        r = self.issue(origin, state)
        self.assertEqual(r.status_code, 200, r.get_json())
        url = r.get_json()["redirect_url"]
        parts = urlsplit(url)
        self.assertEqual(f"{parts.scheme}://{parts.netloc}{parts.path}", f"{origin}/sso/callback")
        q = parse_qs(parts.query)
        self.assertEqual(q["state"], [state])
        return q["code"][0]

    def exchange(self, code, state=STATE, origin=VAMBI):
        headers = {"Origin": origin} if origin else {}
        return self.client.post("/api/v1/auth/sso/exchange", json={"code": code, "state": state}, headers=headers)

    def assertInvalid(self, r):
        self.assertEqual((r.status_code, r.get_json()["error"]["code"]), (401, "sso_invalid"), r.get_json())

    def test_issue_requires_auth(self):
        self.assertEqual(self.issue(headers={}).status_code, 401)

    def test_disallowed_origins(self):
        for bad in ("https://evil.example", "https://vambi.ir.evil.example", "https://vambi.ir/", "https://VAMBI.ir",
                    "https://vambi.ir/sso", "javascript:alert(1)", "//vambi.ir", "", None, "http://vambi.ir"):
            r = self.issue(origin=bad)
            self.assertEqual((r.status_code, r.get_json()["error"]["code"]), (422, "sso_origin_not_allowed"), bad)
        self.assertEqual(self.issue(origin="https://www.vambi.ir").status_code, 200)

    def test_localhost_only_with_flag_and_outside_production(self):
        os.environ.pop("SSO_ALLOW_LOCALHOST", None)
        self.assertFalse(sso_service.is_allowed_origin("http://localhost:3000", production=False))
        r = self.issue(origin="http://localhost:3000")  # test app is APP_ENV=test, flag off → refused
        self.assertEqual((r.status_code, r.get_json()["error"]["code"]), (422, "sso_origin_not_allowed"))
        with mock.patch.dict(os.environ, {"SSO_ALLOW_LOCALHOST": "1"}):
            self.assertTrue(sso_service.is_allowed_origin("http://localhost:3000", production=False))
            self.assertTrue(sso_service.is_allowed_origin("http://127.0.0.1:8080", production=False))
            self.assertFalse(sso_service.is_allowed_origin("http://localhost:3000", production=True))
            self.assertFalse(sso_service.is_allowed_origin("http://localhost.evil.example", production=False))
            self.assertEqual(self.issue(origin="http://localhost:3000").status_code, 200)
        with mock.patch.dict(os.environ, {"SSO_ALLOWED_ORIGINS": "http://vambi.test,https://a.example"}):
            self.assertEqual(sso_service.allowed_origins(production=True), {"https://a.example"})
            self.assertFalse(sso_service.is_allowed_origin(VAMBI, production=True))

    def test_bad_state_refused_at_issue(self):
        for bad in ("short", "x" * 200, "has space here!!!!", None):
            r = self.issue(state=bad)
            self.assertEqual((r.status_code, r.get_json()["error"]["code"]), (422, "sso_invalid_state"), bad)

    def test_exchange_gives_working_token_and_code_is_single_use(self):
        code = self.code()
        r = self.exchange(code)
        self.assertEqual(r.status_code, 200, r.get_json())
        token = r.get_json()["access_token"]
        me = self.client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
        self.assertEqual(me.status_code, 200)
        mine = self.client.get("/api/v1/auth/me", headers=self.h).get_json()["user"]["id"]
        self.assertEqual(me.get_json()["user"]["id"], mine)
        self.assertInvalid(self.exchange(code))  # reuse
        with self.db.read_transaction() as conn:
            actions = [r[0] for r in conn.execute("SELECT action FROM audit_logs WHERE actor_user_id = ?", (mine,))]
            meta = " ".join(r[0] for r in conn.execute("SELECT metadata_json FROM audit_logs WHERE action LIKE 'auth.sso%'"))
        self.assertIn("auth.sso_issued", actions)
        self.assertIn("auth.sso_exchanged", actions)
        self.assertNotIn(code, meta)

    def test_exchange_without_origin_header_is_refused_and_burns_code(self):
        code = self.code()
        self.assertInvalid(self.exchange(code, origin=None))
        self.assertInvalid(self.exchange(code))  # burned by the refused attempt

    def test_expired_code_fails(self):
        code = self.code()
        with self.db.write_transaction() as conn:
            conn.execute("UPDATE sso_codes SET expires_at = '2000-01-01T00:00:00Z'")
        self.assertInvalid(self.exchange(code))

    def test_wrong_state_fails_and_burns_code(self):
        code = self.code()
        self.assertInvalid(self.exchange(code, state="Z" * 24))
        self.assertInvalid(self.exchange(code))

    def test_refused_callback_burns_code(self):
        # The callback page burns a code whose state it refuses by exchanging it with a random state;
        # after that even the right state (e.g. read from a log) cannot redeem it.
        code = self.code()
        self.assertInvalid(self.exchange(code, state="R" * 64))
        self.assertInvalid(self.exchange(code))
        with self.db.read_transaction() as conn:
            self.assertIsNotNone(conn.execute("SELECT used_at FROM sso_codes").fetchone()[0])

    def test_wrong_origin_fails(self):
        code = self.code()
        self.assertInvalid(self.exchange(code, origin="https://evil.example"))
        code = self.code(origin="https://www.vambi.ir")
        self.assertInvalid(self.exchange(code, origin=VAMBI))

    def test_unknown_or_malformed_code_fails_uniformly(self):
        self.assertInvalid(self.exchange("A" * 43))
        self.assertInvalid(self.exchange("bad code"))
        self.assertInvalid(self.exchange(None))

    def test_inactive_user(self):
        code = self.code()
        uid = self.client.get("/api/v1/auth/me", headers=self.h).get_json()["user"]["id"]
        with self.db.write_transaction() as conn:
            conn.execute("UPDATE users SET is_active = 0 WHERE id = ?", (uid,))
        self.assertInvalid(self.exchange(code))  # deactivated between issue and exchange
        self.assertEqual(self.issue().status_code, 401)  # and cannot issue any more

    def test_code_stored_hashed_only(self):
        code = self.code()
        with self.db.read_transaction() as conn:
            row = conn.execute("SELECT * FROM sso_codes").fetchone()
        values = " ".join(str(v) for v in tuple(row))
        self.assertNotIn(code, values)
        self.assertNotIn(STATE, values)
        self.assertEqual(row["code_hash"], hashlib.sha256(code.encode()).hexdigest())
        self.assertEqual(row["target_origin"], VAMBI)
        self.assertIsNone(row["used_at"])

    def test_issue_rate_limited_per_user(self):
        for _ in range(sso_service.ISSUE_PER_USER_10_MIN):
            self.assertEqual(self.issue().status_code, 200)
        r = self.issue()
        self.assertEqual((r.status_code, r.get_json()["error"]["code"]), (429, "sso_rate_limited"))

    def test_exchange_returns_minimal_pricing_context(self):
        r = self.exchange(self.code())
        body = r.get_json()
        self.assertEqual(body["pricing_context"], {"active": True, "tiers": ["public"], "org_ids": [], "member_org_ids": [],
                                                   "wholesale_eligible": False, "buyer_kinds": [], "memberships": []})
        self.assertRegex(body["user_ref"], r"^u[0-9]+\.[0-9a-f]{32}$")
        org = self.create_organization(name="سازمان آزمون SSO")["id"]
        suspended = self.create_organization(name="سازمان معلق آزمون", status="suspended")["id"]
        uid = self.client.get("/api/v1/auth/me", headers=self.h).get_json()["user"]["id"]
        with self.db.write_transaction() as conn:
            for oid in (org, suspended):
                conn.execute("INSERT INTO organization_memberships (organization_id, user_id, role, status) "
                             "VALUES (?,?, 'procurement_agent', 'active')", (oid, uid))
        body2 = self.exchange(self.code()).get_json()
        ctx = body2["pricing_context"]
        self.assertEqual(body2["user_ref"], body["user_ref"])  # stable across logins
        self.assertEqual((ctx["tiers"], ctx["org_ids"], ctx["wholesale_eligible"], ctx["buyer_kinds"]),
                         (["public", "wholesale", "org"], [org], True, ["organization"]))
        [m] = ctx["memberships"]
        self.assertEqual((m["org_id"], m["role"], m["can_buy_for_org"], m["is_admin"]), (org, "procurement_agent", True, False))
