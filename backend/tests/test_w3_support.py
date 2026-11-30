"""Stitch wave 3 — support tickets and conversation (migration 0088).

Synthetic test fixtures only (seeded test catalog, throwaway users); nothing here is runtime business data.
"""
from __future__ import annotations

import sqlite3
import uuid

from tests.base import AppTestCase


def key() -> dict:
    return {"Idempotency-Key": uuid.uuid4().hex}


class _Helpers(AppTestCase):
    PAPER = "office-paper-a4-carton"

    def uid(self, headers: dict) -> int:
        return self.client.get("/api/v1/auth/me", headers=headers).get_json()["user"]["id"]

    def staff(self, *roles: str) -> tuple[int, dict]:
        email, password, r = self.register(f"st{uuid.uuid4().hex[:8]}@example.com")
        uid = r.get_json()["user"]["id"]
        with self.db.write_transaction() as conn:
            conn.execute("UPDATE users SET role='employee' WHERE id=?", (uid,))
            for role in roles:
                conn.execute("INSERT INTO staff_role_assignments (user_id, role, reason) VALUES (?,?, 'synthetic test')", (uid, role))
        return uid, {"Authorization": f"Bearer {self.login(email, password)}"}

    def place(self, headers: dict) -> dict:
        p = self.product(self.PAPER)
        self.set_stock(p["id"], 50)
        self.assertEqual(self.add_to_cart(headers, p["id"], 1).status_code, 201)
        r = self.checkout(headers)
        self.assertEqual(r.status_code, 201, r.get_json())
        return r.get_json()["order"]

    def open_ticket(self, headers: dict, idem: str | None = None, **body):
        payload = {"category": "order", "subject": "پیگیری ارسال", "body": "سفارش من هنوز نرسیده است.", **body}
        return self.client.post("/api/v1/support/tickets", json=payload,
                                headers={**headers, "Idempotency-Key": uuid.uuid4().hex if idem is None else idem})

    def audit(self, action: str) -> list:
        with self.db.read_transaction() as conn:
            return [dict(r) for r in conn.execute("SELECT * FROM audit_logs WHERE action=? ORDER BY id", (action,))]

    def notes(self, user_id: int) -> list:
        with self.db.read_transaction() as conn:
            return [dict(r) for r in conn.execute("SELECT * FROM user_notifications WHERE user_id=? ORDER BY id", (user_id,))]


class CustomerTicketTests(_Helpers):
    def test_create_list_get_and_scope(self):
        _, a = self.new_customer()
        _, b = self.new_customer()
        r = self.open_ticket(a)
        self.assertEqual(r.status_code, 201, r.get_json())
        t = r.get_json()["ticket"]
        self.assertEqual(t["status"], "open")
        self.assertTrue(t["number"].startswith("TK-"))
        self.assertNotIn("customer", t)  # staff-only fields never reach the customer
        self.assertEqual(len(r.get_json()["messages"]), 1)
        self.assertEqual([x["id"] for x in self.client.get("/api/v1/support/tickets", headers=a).get_json()["items"]], [t["id"]])
        self.assertEqual(self.client.get("/api/v1/support/tickets", headers=b).get_json()["items"], [])
        # Another user's ticket is an ordinary 404 on read, reply and close.
        self.assertEqual(self.client.get(f"/api/v1/support/tickets/{t['id']}", headers=b).status_code, 404)
        self.assertEqual(self.client.post(f"/api/v1/support/tickets/{t['id']}/messages", json={"body": "سلام"},
                                          headers={**b, **key()}).status_code, 404)
        self.assertEqual(self.client.post(f"/api/v1/support/tickets/{t['id']}/close", headers=b).status_code, 404)
        self.assertEqual(self.client.get("/api/v1/support/tickets").status_code, 401)
        self.assertEqual(len(self.audit("support_ticket_created")), 1)

    def test_idempotent_create(self):
        _, a = self.new_customer()
        idem = uuid.uuid4().hex
        first = self.open_ticket(a, idem)
        again = self.open_ticket(a, idem)
        self.assertEqual(first.status_code, 201)
        self.assertEqual(again.status_code, 200)
        self.assertEqual(again.get_json()["ticket"]["id"], first.get_json()["ticket"]["id"])
        self.assertFalse(again.get_json()["created"])
        conflict = self.open_ticket(a, idem, subject="موضوعی دیگر")
        self.assertEqual(conflict.status_code, 409)
        self.assertEqual(self.open_ticket(a, "", subject="x" * 10).status_code, 422)  # key required

    def test_validation_lengths_and_choices(self):
        _, a = self.new_customer()
        self.assertEqual(self.open_ticket(a, subject="ab").status_code, 422)
        self.assertEqual(self.open_ticket(a, subject="x" * 151).status_code, 422)
        self.assertEqual(self.open_ticket(a, body="x" * 4001).status_code, 422)
        self.assertEqual(self.open_ticket(a, category="hack").status_code, 422)
        self.assertEqual(self.open_ticket(a, priority="critical").status_code, 422)

    def test_linked_order_must_be_own_and_never_shows_amounts(self):
        _, a = self.new_customer()
        _, b = self.new_customer()
        order = self.place(a)
        number = order["order_number"]
        # Persian digits in the order number are normalised, not stripped.
        persian = number.translate(str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")).lower()
        r = self.open_ticket(a, order_number=persian)
        self.assertEqual(r.status_code, 201, r.get_json())
        ref = r.get_json()["ticket"]["order"]
        self.assertEqual(ref["order_number"], number)
        self.assertEqual(set(ref), {"order_number", "status", "channel"})
        self.assertNotIn("minor", str(r.get_json()))
        # Someone else's order is indistinguishable from a missing one.
        other = self.open_ticket(b, order_number=number)
        self.assertEqual(other.status_code, 422)
        self.assertEqual(other.get_json()["error"]["code"], "order_not_found")
        meta = self.client.get("/api/v1/support/meta", headers=a).get_json()
        self.assertEqual([o["order_number"] for o in meta["orders"]], [number])
        self.assertNotIn("minor", str(meta))
        self.assertEqual(self.client.get("/api/v1/support/meta", headers=b).get_json()["orders"], [])

    def test_conversation_status_flow_and_close(self):
        _, a = self.new_customer()
        t = self.open_ticket(a).get_json()["ticket"]
        idem = key()
        r = self.client.post(f"/api/v1/support/tickets/{t['id']}/messages", json={"body": "توضیح بیشتر"}, headers={**a, **idem})
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.get_json()["ticket"]["status"], "waiting_support")
        replay = self.client.post(f"/api/v1/support/tickets/{t['id']}/messages", json={"body": "توضیح بیشتر"}, headers={**a, **idem})
        self.assertEqual(replay.status_code, 200)
        self.assertEqual(len(replay.get_json()["messages"]), 2)
        self.assertEqual(self.client.post(f"/api/v1/support/tickets/{t['id']}/messages", json={"body": "متن دیگر"},
                                          headers={**a, **idem}).status_code, 409)
        self.assertEqual(self.client.post(f"/api/v1/support/tickets/{t['id']}/messages", json={"body": "بدون کلید"},
                                          headers=a).status_code, 422)
        c = self.client.post(f"/api/v1/support/tickets/{t['id']}/close", headers=a)
        self.assertEqual(c.get_json()["ticket"]["status"], "closed")
        closed = self.client.post(f"/api/v1/support/tickets/{t['id']}/messages", json={"body": "باز هم"}, headers={**a, **key()})
        self.assertEqual(closed.status_code, 409)
        self.assertEqual(closed.get_json()["error"]["code"], "ticket_closed")
        self.assertEqual(len(self.client.get("/api/v1/support/tickets?status=active", headers=a).get_json()["items"]), 0)

    def test_per_user_rate_limits(self):
        _, a = self.new_customer()
        _, b = self.new_customer()
        for i in range(5):
            self.assertEqual(self.open_ticket(a, subject=f"موضوع شماره {i}").status_code, 201)
        limited = self.open_ticket(a, subject="ششمین تیکت")
        self.assertEqual(limited.status_code, 429)
        self.assertEqual(self.open_ticket(b).status_code, 201)  # per user, not global
        # Messages: 20 per 10 minutes per author (5 opening messages already count).
        tid = self.client.get("/api/v1/support/tickets", headers=a).get_json()["items"][0]["id"]
        codes = [self.client.post(f"/api/v1/support/tickets/{tid}/messages", json={"body": f"پیام {i}"},
                                  headers={**a, **key()}).status_code for i in range(16)]
        self.assertEqual(codes[:15], [201] * 15)
        self.assertEqual(codes[15], 429)

    def test_messages_are_append_only(self):
        _, a = self.new_customer()
        self.open_ticket(a)
        with self.assertRaises(sqlite3.DatabaseError):
            with self.db.write_transaction() as conn:
                conn.execute("UPDATE support_ticket_messages SET body='x'")
        with self.assertRaises(sqlite3.DatabaseError):
            with self.db.write_transaction() as conn:
                conn.execute("DELETE FROM support_ticket_messages")


class StaffQueueTests(_Helpers):
    def test_access_control(self):
        _, cust = self.new_customer()
        _, fin = self.staff("finance")
        _, sup = self.staff("support")
        admin = self.admin_headers()
        for h, code in ((cust, 403), (fin, 403), (sup, 200), (admin, 200)):
            self.assertEqual(self.client.get("/api/v1/admin/support/tickets", headers=h).status_code, code)
        t = self.open_ticket(cust).get_json()["ticket"]
        self.assertEqual(self.client.post(f"/api/v1/admin/support/tickets/{t['id']}/close", headers=fin).status_code, 403)
        self.assertEqual(self.client.post(f"/api/v1/admin/support/tickets/{t['id']}/close", headers=cust).status_code, 403)

    def test_reply_assign_close_reopen_audited_and_notified(self):
        _, cust = self.new_customer()
        cust_id = self.uid(cust)
        sup_id, sup = self.staff("support")
        other_id, _ = self.staff("support")
        t = self.open_ticket(cust, priority="urgent").get_json()["ticket"]
        q = self.client.get("/api/v1/admin/support/tickets?assigned=none", headers=sup).get_json()
        self.assertEqual([i["id"] for i in q["items"]], [t["id"]])
        self.assertEqual(q["items"][0]["customer"]["id"], cust_id)
        self.assertEqual(q["counts"]["open"], 1)
        r = self.client.post(f"/api/v1/admin/support/tickets/{t['id']}/messages", json={"body": "در حال بررسی هستیم."},
                             headers={**sup, **key()})
        self.assertEqual(r.status_code, 201, r.get_json())
        self.assertEqual(r.get_json()["ticket"]["status"], "waiting_customer")
        self.assertEqual(r.get_json()["ticket"]["assigned_to"]["id"], sup_id)  # first responder takes it
        self.assertEqual([n["kind"] for n in self.notes(cust_id)], ["support_reply"])
        # Customer view hides staff identity.
        mine = self.client.get(f"/api/v1/support/tickets/{t['id']}", headers=cust).get_json()
        self.assertEqual(mine["messages"][-1]["author_name"], "کارشناس پشتیبانی")
        self.assertNotIn("assigned_to", mine["ticket"])
        # Assign to a colleague → they are notified; a non-agent is refused.
        a = self.client.post(f"/api/v1/admin/support/tickets/{t['id']}/assign", json={"assigned_user_id": other_id}, headers=sup)
        self.assertEqual(a.status_code, 200, a.get_json())
        self.assertEqual([n["kind"] for n in self.notes(other_id)], ["support_assigned"])
        self.assertEqual(self.client.post(f"/api/v1/admin/support/tickets/{t['id']}/assign", json={"assigned_user_id": cust_id},
                                          headers=sup).status_code, 422)
        # Customer answers → assigned agent notified, status waiting_support.
        self.client.post(f"/api/v1/support/tickets/{t['id']}/messages", json={"body": "ممنون"}, headers={**cust, **key()})
        self.assertIn("support_customer_reply", [n["kind"] for n in self.notes(other_id)])
        self.assertEqual(self.client.post(f"/api/v1/admin/support/tickets/{t['id']}/priority", json={"priority": "normal"},
                                          headers=sup).get_json()["ticket"]["priority"], "normal")
        c = self.client.post(f"/api/v1/admin/support/tickets/{t['id']}/close", headers=sup)
        self.assertEqual(c.get_json()["ticket"]["status"], "closed")
        self.assertEqual(self.client.post(f"/api/v1/admin/support/tickets/{t['id']}/messages", json={"body": "x y"},
                                          headers={**sup, **key()}).status_code, 409)
        ro = self.client.post(f"/api/v1/admin/support/tickets/{t['id']}/reopen", headers=sup)
        self.assertEqual(ro.get_json()["ticket"]["status"], "waiting_support")
        for action in ("support_ticket_replied", "support_ticket_assigned", "support_ticket_priority",
                       "support_ticket_closed", "support_ticket_reopened"):
            self.assertEqual(len(self.audit(action)), 1, action)
        # No SMS: only in-app notifications are written by this feature.
        self.assertTrue(all(n["kind"].startswith("support_") for n in self.notes(cust_id)))

    def test_queue_filters_and_persian_search(self):
        _, cust = self.new_customer()
        _, sup = self.staff("support")
        t1 = self.open_ticket(cust, subject="مشکل در پرداخت", category="payment").get_json()["ticket"]
        self.open_ticket(cust, subject="سؤال دربارهٔ کالا", category="product")
        got = self.client.get("/api/v1/admin/support/tickets?category=payment", headers=sup).get_json()["items"]
        self.assertEqual([i["id"] for i in got], [t1["id"]])
        persian_no = t1["number"].replace("TK-", "").translate(str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹"))
        got = self.client.get("/api/v1/admin/support/tickets", query_string={"q": persian_no}, headers=sup).get_json()["items"]
        self.assertEqual([i["id"] for i in got], [t1["id"]])
        self.assertEqual(self.client.get("/api/v1/admin/support/tickets?status=bogus", headers=sup).status_code, 422)
        self.assertEqual(self.client.get("/api/v1/admin/support/tickets/999999", headers=sup).status_code, 404)

    def test_revoked_staff_cannot_write(self):
        _, cust = self.new_customer()
        sup_id, sup = self.staff("support")
        t = self.open_ticket(cust).get_json()["ticket"]
        with self.db.write_transaction() as conn:
            conn.execute("UPDATE staff_role_assignments SET revoked_at='now' WHERE user_id=?", (sup_id,))
        self.assertEqual(self.client.post(f"/api/v1/admin/support/tickets/{t['id']}/close", headers=sup).status_code, 403)

    def test_org_order_ticket_exposes_no_prices(self):
        org, admin_headers, admin, emp = self.org_fixture()
        auth = {"Authorization": emp["headers"]["Authorization"]}
        order = self.place(auth)
        r = self.open_ticket(auth, order_number=order["order_number"], category="organization")
        self.assertEqual(r.status_code, 201, r.get_json())
        _, sup = self.staff("support")
        detail = self.client.get(f"/api/v1/admin/support/tickets/{r.get_json()['ticket']['id']}", headers=sup).get_json()
        self.assertNotIn("minor", str(detail))
        self.assertNotIn("price", str(detail))
