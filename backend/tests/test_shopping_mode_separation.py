"""Owner decision D-2026-11-29-2 «پیش‌فرض شخصی؛ سازمانی بعد از ورود» (2026-11-29).

Server rule: personal for everyone; staff for an active member (any role) of an active organization; org
(«سازمانی و عمده») only for an active PURCHASING role (organization_admin / procurement_agent /
organization_finance) of an active organization. Synthetic test fixtures only (throwaway users and
organizations, seeded test catalog); nothing here is runtime business data.
"""
from __future__ import annotations

import uuid

from tests.base import AppTestCase

STAFF = {"X-Shopping-Mode": "staff"}
ORG = {"X-Shopping-Mode": "org"}
PAPER = "office-paper-a4-carton"


class _Base(AppTestCase):
    def auth_of(self, member: dict) -> dict:
        return {"Authorization": member["headers"]["Authorization"]}

    def access(self, headers: dict) -> dict:
        r = self.client.get("/api/v1/me/shopping-access", headers=headers)
        self.assertEqual(r.status_code, 200, r.get_json())
        return r.get_json()

    def stocked(self) -> dict:
        p = self.product(PAPER)
        self.set_stock(p["id"], 50)
        return p


class OrgModeRuleTest(_Base):
    def test_ordinary_customer_cannot_use_org_mode(self):
        _, customer = self.new_customer()
        p = self.stocked()
        r = self.add_to_cart({**customer, **ORG}, p["id"], 1)
        self.assertEqual((r.status_code, r.get_json()["error"]["code"]), (403, "shopping_mode_not_allowed"))
        # reading the org cart never breaks and never creates a cart; it reports the mode as closed
        view = self.client.get("/api/v1/cart", headers={**customer, **ORG}).get_json()
        self.assertEqual((view["items"], view["mode_access"]["allowed"]), ([], False))
        self.assertEqual(self.client.get("/api/v1/checkout/quote", headers={**customer, **ORG}).status_code, 403)
        r = self.client.post("/api/v1/checkout", json={"shipping_address": self.DEFAULT_ADDRESS},
                             headers={**customer, **ORG, "Idempotency-Key": uuid.uuid4().hex})
        self.assertEqual((r.status_code, r.get_json()["error"]["code"]), (403, "shopping_mode_not_allowed"))
        with self.db.read_transaction() as conn:
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM carts WHERE shopping_mode='org'").fetchone()[0], 0)
        # personal shopping is untouched
        self.assertEqual(self.add_to_cart(customer, p["id"], 1).status_code, 201)

    def test_plain_employee_has_staff_but_not_org(self):
        org, admin_headers, _, emp = self.org_fixture(credit_minor=0)
        auth = self.auth_of(emp)
        p = self.stocked()
        self.assertEqual(self.add_to_cart({**auth, **STAFF}, p["id"], 1).status_code, 201)
        r = self.add_to_cart({**auth, **ORG}, p["id"], 1)
        self.assertEqual((r.status_code, r.get_json()["error"]["code"]), (403, "shopping_mode_not_allowed"))

    def test_purchasing_roles_may_use_org_mode(self):
        org, admin_headers, _, _ = self.org_fixture(credit_minor=0)
        p = self.stocked()
        self.assertEqual(self.add_to_cart({**admin_headers, **ORG}, p["id"], 1).status_code, 201)
        for role in ("procurement_agent", "organization_finance"):
            m = self.add_employee(org["id"], admin_headers, role=role)
            self.assertEqual(self.add_to_cart({**self.auth_of(m), **ORG}, p["id"], 1).status_code, 201, role)

    def test_inactive_membership_or_suspended_org_closes_org_mode(self):
        org, admin_headers, admin, _ = self.org_fixture(credit_minor=0)
        p = self.stocked()
        with self.db.write_transaction() as conn:
            conn.execute("UPDATE organizations SET status='suspended' WHERE id=?", (org["id"],))
        self.assertEqual(self.add_to_cart({**admin_headers, **ORG}, p["id"], 1).status_code, 403)
        with self.db.write_transaction() as conn:
            conn.execute("UPDATE organizations SET status='active' WHERE id=?", (org["id"],))
            conn.execute("UPDATE organization_memberships SET status='inactive' WHERE id=?", (admin["id"],))
        self.assertEqual(self.add_to_cart({**admin_headers, **ORG}, p["id"], 1).status_code, 403)

    def test_losing_entitlement_keeps_the_cart_readable(self):
        org, admin_headers, admin, _ = self.org_fixture(credit_minor=0)
        p = self.stocked()
        self.assertEqual(self.add_to_cart({**admin_headers, **ORG}, p["id"], 2).status_code, 201)
        with self.db.write_transaction() as conn:
            conn.execute("UPDATE organization_memberships SET role='employee' WHERE id=?", (admin["id"],))
        view = self.client.get("/api/v1/cart", headers={**admin_headers, **ORG}).get_json()
        self.assertEqual((len(view["items"]), view["mode_access"]["allowed"]), (1, False))
        self.assertEqual(self.client.get("/api/v1/checkout/quote", headers={**admin_headers, **ORG}).status_code, 403)
        # the personal cart (the client's silent fallback) works
        self.assertEqual(self.add_to_cart(admin_headers, p["id"], 1).status_code, 201)

    def test_invalid_mode_still_rejected(self):
        _, customer = self.new_customer()
        r = self.client.get("/api/v1/cart", headers={**customer, "X-Shopping-Mode": "bulk"})
        self.assertEqual((r.status_code, r.get_json()["error"]["code"]), (422, "invalid_shopping_mode"))


class ShoppingAccessEndpointTest(_Base):
    def test_guest_is_refused(self):
        self.assertEqual(self.client.get("/api/v1/me/shopping-access").status_code, 401)

    def test_ordinary_customer_sees_personal_only(self):
        _, customer = self.new_customer()
        a = self.access(customer)
        self.assertEqual((a["default_mode"], a["allowed_modes"], a["organizations"]), ("personal", ["personal"], []))
        self.assertEqual(a["panels"], {"organization": False, "benefits": False})
        self.assertFalse(a["modes"]["org"]["allowed"])
        self.assertTrue(a["modes"]["org"]["reason"])

    def test_employee_and_admin(self):
        org, admin_headers, _, emp = self.org_fixture(credit_minor=0)
        e = self.access(self.auth_of(emp))
        self.assertEqual(e["allowed_modes"], ["personal", "staff"])
        self.assertEqual(e["panels"], {"organization": False, "benefits": True})
        self.assertEqual([(o["id"], o["role"], o["org_purchasing"]) for o in e["organizations"]],
                         [(org["id"], "employee", False)])
        a = self.access(admin_headers)
        self.assertEqual(a["allowed_modes"], ["personal", "staff", "org"])
        self.assertEqual(a["panels"], {"organization": True, "benefits": True})
        self.assertEqual(a["modes"]["org"]["organization_id"], org["id"])

    def test_endpoint_matches_cart_summary(self):
        org, admin_headers, _, emp = self.org_fixture(credit_minor=0)
        _, customer = self.new_customer()
        for h in (customer, self.auth_of(emp), admin_headers):
            summary = {m["shopping_mode"]: m["allowed"] for m in
                       self.client.get("/api/v1/cart/summary", headers=h).get_json()["modes"]}
            a = self.access(h)
            self.assertEqual(summary, {m: v["allowed"] for m, v in a["modes"].items()})

    def test_suspended_org_is_not_listed(self):
        org, admin_headers, _, emp = self.org_fixture(credit_minor=0)
        with self.db.write_transaction() as conn:
            conn.execute("UPDATE organizations SET status='suspended' WHERE id=?", (org["id"],))
        a = self.access(admin_headers)
        self.assertEqual((a["allowed_modes"], a["organizations"]), (["personal"], []))
