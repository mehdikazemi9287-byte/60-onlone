"""Independent review fixes for wave 3 (staff group orders, migration 0089).

The service reads the group/member row, then writes. On PostgreSQL (READ COMMITTED) two requests can both read the
old state; the writes must therefore re-check the state in the UPDATE itself. These tests simulate the stale read
by handing the service the row as it was BEFORE a concurrent request committed.
Isolated synthetic SQLite DB per test; all names/prices are labelled test fixtures."""
import uuid
from unittest import mock

from app.services import staff_group_order_service as svc
from tests.test_w3_orgcat import OrgcatBase


class GroupOrderStaleReadTests(OrgcatBase):
    def setUp(self):
        super().setUp()
        self.make_pack("rv-a")
        self.org = self.create_organization()
        self.admin_h, _ = self.make_org_admin(self.org["id"])
        self.open_program(self.org["id"], self.admin_h, ["rv-a"])
        self.alice = self.add_employee(self.org["id"], self.admin_h)
        self.bob = self.add_employee(self.org["id"], self.admin_h)

    def h(self, m):
        return {"Authorization": m["headers"]["Authorization"]}

    def _group_with_bob_item(self) -> int:
        r = self.client.post("/api/v1/me/group-orders", headers=self.h(self.alice), json={"title": "آزمون بازبینی"})
        g = r.get_json()["group"]
        self.assertEqual(self.client.post("/api/v1/me/group-orders/join", headers=self.h(self.bob),
                                          json={"code": g["invite_code"]}).status_code, 200)
        self.assertEqual(self.client.put(f"/api/v1/me/group-orders/{g['id']}/items", headers=self.h(self.bob),
                                         json={"pack_slug": "rv-a", "quantity": 1}).status_code, 200)
        return g["id"]

    def _snapshot(self, gid: int, user_id: int):
        with self.db.read_transaction() as conn:
            return svc._group_for_member(conn, gid, user_id)

    def test_concurrent_double_move_to_cart_adds_packs_once(self):
        gid = self._group_with_bob_item()
        self.assertEqual(self.client.post(f"/api/v1/me/group-orders/{gid}/lock", headers=self.h(self.alice)).status_code, 200)
        stale = self._snapshot(gid, self._uid(self.bob))
        r = self.client.post(f"/api/v1/me/group-orders/{gid}/move-to-cart",
                             headers={**self.h(self.bob), "Idempotency-Key": uuid.uuid4().hex})
        self.assertEqual(r.status_code, 200, r.get_json())
        # second request with another key that read share_status='open' before the first committed
        with mock.patch.object(svc, "_group_for_member", return_value=stale):
            r = self.client.post(f"/api/v1/me/group-orders/{gid}/move-to-cart",
                                 headers={**self.h(self.bob), "Idempotency-Key": uuid.uuid4().hex})
        self.assertEqual(r.status_code, 409, r.get_json())
        cart = self.client.get("/api/v1/cart", headers=self.bob["headers"]).get_json()
        self.assertEqual(sorted(i["quantity"] for i in cart["items"]), [1, 1, 1])  # not doubled

    def test_item_edit_after_concurrent_lock_is_refused(self):
        gid = self._group_with_bob_item()
        stale = self._snapshot(gid, self._uid(self.bob))  # status still 'open'
        self.assertEqual(self.client.post(f"/api/v1/me/group-orders/{gid}/lock", headers=self.h(self.alice)).status_code, 200)
        with mock.patch.object(svc, "_group_for_member", return_value=stale):
            r = self.client.put(f"/api/v1/me/group-orders/{gid}/items", headers=self.h(self.bob),
                                json={"pack_slug": "rv-a", "quantity": 9})
        self.assertEqual(r.status_code, 409, r.get_json())
        with self.db.read_transaction() as conn:
            q = conn.execute("SELECT SUM(quantity) FROM staff_group_order_items WHERE group_order_id=?", (gid,)).fetchone()[0]
        self.assertEqual(q, 1)

    def test_lock_and_cancel_do_not_overwrite_each_other(self):
        gid = self._group_with_bob_item()
        stale = self._snapshot(gid, self._uid(self.alice))
        self.assertEqual(self.client.post(f"/api/v1/me/group-orders/{gid}/cancel", headers=self.h(self.alice)).status_code, 200)
        with mock.patch.object(svc, "_group_for_member", return_value=stale):
            r = self.client.post(f"/api/v1/me/group-orders/{gid}/lock", headers=self.h(self.alice))
        self.assertEqual(r.status_code, 409, r.get_json())
        with self.db.read_transaction() as conn:
            st = conn.execute("SELECT status FROM staff_group_orders WHERE id=?", (gid,)).fetchone()[0]
        self.assertEqual(st, "cancelled")

    def _uid(self, member) -> int:
        return int(member["user_id"])
