"""Panel discovery against an isolated synthetic SQLite DB; no production data."""
import dataclasses

from app.main import create_app
from tests.base import AppTestCase


class AccountContextsTests(AppTestCase):
    seed_data = False
    url = "/api/v1/me/contexts"

    def contexts(self, headers):
        response = self.client.get(self.url, headers=headers)
        self.assertEqual(response.status_code, 200, response.get_json())
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        return response.get_json()

    def test_guest_and_revoked_session_are_rejected(self):
        self.assertEqual(self.client.get(self.url).status_code, 401)
        _, headers = self.new_customer()
        self.assertEqual(self.client.post("/api/v1/auth/logout", headers=headers).status_code, 200)
        self.assertEqual(self.client.get(self.url, headers=headers).status_code, 401)

    def test_personal_and_bulk_do_not_imply_org_or_operations_access(self):
        _, headers = self.new_customer()
        out = self.contexts(headers)
        self.assertTrue(out["personal"])
        self.assertEqual(out["staff"], [])
        self.assertEqual(out["org_panels"], [])
        self.assertFalse(out["ops"])
        self.assertFalse(out["admin"])
        self.assertTrue(out["shopping_modes"]["personal"]["allowed"])
        # D-2026-11-29-2 (merged 2026-11-30): org/bulk mode only for an organization's purchasing roles; a plain
        # customer is personal-only (the live 2026-11-28 code still allowed "org" for every customer).
        self.assertFalse(out["shopping_modes"]["org"]["allowed"])
        self.assertFalse(out["shopping_modes"]["staff"]["allowed"])

    def test_membership_is_scoped_and_refreshes_without_relogin(self):
        org = self.create_organization()
        headers, member = self.make_org_admin(org["id"])
        other = self.create_organization(name="Other synthetic organization")
        self.make_org_admin(other["id"])
        out = self.contexts(headers)
        self.assertEqual([r["org_id"] for r in out["org_panels"]], [org["id"]])
        self.assertEqual(set(out["org_panels"][0]), {"org_id", "name", "role", "procurement_role"})
        self.assertFalse(out["ops"])
        self.assertTrue(out["shopping_modes"]["staff"]["allowed"])
        with self.db.write_transaction() as conn:
            conn.execute("UPDATE organization_memberships SET status='inactive' WHERE id=?", (member["id"],))
        self.assertEqual(self.contexts(headers)["org_panels"], [])
        self.assertFalse(self.contexts(headers)["shopping_modes"]["staff"]["allowed"])

    def test_suspended_organization_and_invited_membership_are_excluded(self):
        org = self.create_organization()
        headers, member = self.make_org_admin(org["id"])
        with self.db.write_transaction() as conn:
            conn.execute("UPDATE organizations SET status='suspended' WHERE id=?", (org["id"],))
        self.assertEqual(self.contexts(headers)["staff"], [])
        with self.db.write_transaction() as conn:
            conn.execute("UPDATE organizations SET status='active' WHERE id=?", (org["id"],))
            conn.execute("UPDATE organization_memberships SET status='invited' WHERE id=?", (member["id"],))
        self.assertEqual(self.contexts(headers)["org_panels"], [])

    def test_operations_requires_own_active_mandate(self):
        org = self.create_organization()
        headers, member = self.make_org_admin(org["id"])
        with self.db.write_transaction() as conn:
            conn.execute("INSERT INTO organization_operations_grants VALUES (?,?,?,?,?)",
                         (org["id"], member["user_id"], "case_agent", "active", "SYNTHETIC TEST"))
        self.assertTrue(self.contexts(headers)["ops"])
        self.assertFalse(self.contexts(self.admin_headers())["ops"])
        with self.db.write_transaction() as conn:
            conn.execute("UPDATE organization_operations_grants SET status='revoked' WHERE user_id=?", (member["user_id"],))
        self.assertFalse(self.contexts(headers)["ops"])

    def test_admin_mfa_and_role_demotion_are_respected(self):
        headers = self.admin_headers()
        self.assertTrue(self.contexts(headers)["admin"])
        self.client = create_app(dataclasses.replace(self.settings, admin_mfa_enforce="all"), self.db).test_client()
        self.assertFalse(self.contexts(headers)["admin"])
        self.client = self.app.test_client()
        uid = self.client.get("/api/v1/auth/me", headers=headers).get_json()["user"]["id"]
        with self.db.write_transaction() as conn:
            conn.execute("UPDATE users SET role='customer' WHERE id=?", (uid,))
        self.assertFalse(self.contexts(headers)["admin"])

    def test_scoped_staff_is_not_operations_and_obeys_mfa_and_revocation(self):
        _, headers = self.new_customer()
        uid = self.client.get("/api/v1/auth/me", headers=headers).get_json()["user"]["id"]
        with self.db.write_transaction() as conn:
            conn.execute("INSERT INTO staff_role_assignments (user_id,role,reason) VALUES (?, 'support', 'synthetic test')", (uid,))
        self.assertTrue(self.contexts(headers)["admin"])
        self.assertFalse(self.contexts(headers)["ops"])
        self.client = create_app(dataclasses.replace(self.settings, admin_mfa_enforce="all"), self.db).test_client()
        self.assertFalse(self.contexts(headers)["admin"])
        self.client = self.app.test_client()
        with self.db.write_transaction() as conn:
            conn.execute("UPDATE staff_role_assignments SET revoked_at='now' WHERE user_id=?", (uid,))
        self.assertFalse(self.contexts(headers)["admin"])

    def test_discovery_does_not_create_carts_or_change_memberships(self):
        _, headers = self.new_customer()
        tables = ("carts", "orders", "organization_memberships", "organization_operations_grants")
        def snapshot():
            with self.db.read_transaction() as conn:
                return {table: [dict(r) for r in conn.execute("SELECT * FROM " + table)] for table in tables}
        before = snapshot()
        self.contexts(headers)
        self.assertEqual(before, snapshot())

    def test_admin_with_scoped_role_cannot_bypass_super_admin_mfa(self):
        headers = self.admin_headers()
        uid = self.client.get("/api/v1/auth/me", headers=headers).get_json()["user"]["id"]
        with self.db.write_transaction() as conn:
            conn.execute("INSERT INTO staff_role_assignments (user_id,role,reason) VALUES (?, 'support', 'synthetic test')", (uid,))
        self.client = create_app(dataclasses.replace(self.settings, admin_mfa_enforce="super_admin"), self.db).test_client()
        self.assertFalse(self.contexts(headers)["admin"])

    def test_client_cannot_select_another_user_and_disabled_user_is_rejected(self):
        _, headers = self.new_customer()
        uid = self.client.get("/api/v1/auth/me", headers=headers).get_json()["user"]["id"]
        org = self.create_organization()
        _, member = self.make_org_admin(org["id"])
        response = self.client.get(self.url + "?user_id=" + str(member["user_id"]), headers=headers)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["org_panels"], [])
        with self.db.write_transaction() as conn:
            conn.execute("UPDATE users SET is_active=0 WHERE id=?", (uid,))
        self.assertEqual(self.client.get(self.url, headers=headers).status_code, 401)


class AccountContextsAgreeWithShoppingAccessTests(AppTestCase):
    """Merge 2026-11-30: /me/contexts and /me/shopping-access come from one rule (shopping_mode)."""
    seed_data = False

    def both(self, headers):
        ctx = self.client.get("/api/v1/me/contexts", headers=headers)
        acc = self.client.get("/api/v1/me/shopping-access", headers=headers)
        self.assertEqual(ctx.status_code, 200, ctx.get_json())
        self.assertEqual(acc.status_code, 200, acc.get_json())
        return ctx.get_json(), acc.get_json()

    def assert_agree(self, headers):
        ctx, acc = self.both(headers)
        for mode, state in acc["modes"].items():
            self.assertEqual(ctx["shopping_modes"][mode]["allowed"], state["allowed"], mode)
        self.assertEqual(bool(ctx["org_panels"]), acc["panels"]["organization"])
        self.assertEqual(bool(ctx["staff"]), acc["panels"]["benefits"])
        return ctx, acc

    def test_customer_employee_and_buyer_agree(self):
        _, customer = self.new_customer()
        ctx, _ = self.assert_agree(customer)
        self.assertEqual(ctx["org_panels"], [])
        org = self.create_organization()
        buyer, _ = self.make_org_admin(org["id"])
        ctx, _ = self.assert_agree(buyer)
        self.assertEqual([r["org_id"] for r in ctx["org_panels"]], [org["id"]])
        employee, member = self.make_org_admin(org["id"])
        with self.db.write_transaction() as conn:
            conn.execute("UPDATE organization_memberships SET role='employee' WHERE id=?", (member["id"],))
        ctx, acc = self.assert_agree(employee)
        self.assertEqual(ctx["org_panels"], [])          # employee: benefits panel, not the organization panel
        self.assertEqual([r["org_id"] for r in ctx["staff"]], [org["id"]])
        self.assertFalse(acc["modes"]["org"]["allowed"])
