"""Discount codes «کد تخفیف» (migration 0097), behind DISCOUNT_CODES_ENABLED (default off).

Proves: flag off = no effect anywhere; discount before VAT (shipping VAT unchanged, never discounted); integer
floor + cap; min purchase; dates; total and per-user limits; personal-only (never staff/organization carts);
order + ledger snapshot balances; disabled/expired code refuses checkout instead of silently charging more;
admin create/list/disable, no delete; brute-force guard. Synthetic, clearly labelled [TEST] data only.
"""
from __future__ import annotations

import os
from datetime import datetime, timedelta, timezone
from unittest import mock

from app.services import discount_code_service
from tests.base import AppTestCase

RATE_BPS = 1000
ON = {"DISCOUNT_CODES_ENABLED": "1"}


def _ts(days: int) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%SZ")


class DiscountCodeTestBase(AppTestCase):
    def setUp(self):
        super().setUp()
        self._env = mock.patch.dict(os.environ, ON)
        self._env.start()
        self.addCleanup(self._env.stop)

    def make_code(self, code="TEST10", **over):
        body = {"code": code, "kind": "percent", "percent_bps": 1000, "max_discount_minor": 50_000_000,
                "ends_at": _ts(30), "description": "[TEST] synthetic"}
        body.update(over)
        r = self.client.post("/api/v1/admin/discount-codes", json=body, headers=self.admin_headers())
        self.assertEqual(r.status_code, 201, r.get_json())
        return r.get_json()["discount_code"]

    def cart(self, qty=1):
        _, headers = self.new_customer()
        kettle = self.product("appliance-kettle-2l")
        self.set_stock(kettle["id"], 50)
        self.assertEqual(self.add_to_cart(headers, kettle["id"], qty).status_code, 201)
        return headers

    def apply(self, headers, code):
        return self.client.post("/api/v1/cart/discount-code", json={"code": code}, headers=headers)


class FlagTest(DiscountCodeTestBase):
    def test_flag_off_by_default_hides_and_ignores_codes(self):
        self.make_code()
        headers = self.cart()
        self.assertEqual(self.apply(headers, "TEST10").status_code, 200)
        with mock.patch.dict(os.environ, {"DISCOUNT_CODES_ENABLED": ""}):
            self.assertFalse(discount_code_service.enabled())
            r = self.apply(headers, "TEST10")
            self.assertEqual(r.status_code, 404)
            self.assertEqual(r.get_json()["error"]["code"], "discount_codes_disabled")
            q = self.quote(headers)  # a code already on the cart has no effect while the flag is off
            self.assertEqual(q["code_discount_minor"], 0)
            self.assertIsNone(q["discount_code"])
            self.assertFalse(q["discount_codes_enabled"])
            self.assertEqual(q["cart"]["subtotal_minor"], q["cart"]["gross_subtotal_minor"])


class MoneyTest(DiscountCodeTestBase):
    def test_percent_discount_before_vat_and_shipping_untouched(self):
        self.make_code()
        headers = self.cart()
        before = self.quote(headers)
        self.assertEqual(self.apply(headers, "test10").status_code, 200)  # case-insensitive
        q = self.quote(headers)
        gross, ship = before["cart"]["subtotal_minor"], before["cart"]["shipping_fee_minor"]
        disc = min(gross * 1000 // 10_000, 50_000_000)
        self.assertEqual(q["code_discount_minor"], disc)
        self.assertEqual(q["cart"]["subtotal_minor"], gross - disc)
        self.assertEqual(q["cart"]["shipping_fee_minor"], ship)
        self.assertEqual(q["taxable_base_minor"], gross - disc + ship)
        self.assertEqual(q["tax_minor"], (gross - disc + ship) * RATE_BPS // 10_000)
        self.assertEqual(q["cart"]["total_minor"], gross - disc + ship + q["tax_minor"])
        self.assertLess(q["tax_minor"], before["tax_minor"])

    def test_cap_and_fixed_amount_never_exceed_subtotal(self):
        headers = self.cart()
        gross = self.quote(headers)["cart"]["subtotal_minor"]
        self.make_code("CAP1", percent_bps=10_000, max_discount_minor=1_000)
        self.assertEqual(self.apply(headers, "CAP1").status_code, 200)
        self.assertEqual(self.quote(headers)["code_discount_minor"], 1_000)
        self.make_code("BIGFIX", kind="fixed", percent_bps=None, max_discount_minor=None, amount_minor=gross * 10)
        self.assertEqual(self.apply(headers, "BIGFIX").status_code, 200)
        q = self.quote(headers)
        self.assertEqual(q["code_discount_minor"], gross)  # floored at zero merchandise, shipping still paid
        self.assertEqual(q["cart"]["subtotal_minor"], 0)
        self.assertEqual(q["tax_minor"], q["cart"]["shipping_fee_minor"] * RATE_BPS // 10_000)

    def test_checkout_snapshot_order_and_ledger_balance(self):
        self.make_code()
        headers = self.cart()
        self.apply(headers, "TEST10")
        q = self.quote(headers)
        r = self.checkout(headers)
        self.assertEqual(r.status_code, 201, r.get_json())
        order = r.get_json()["order"]
        self.assertEqual(order["code_discount_minor"], q["code_discount_minor"])
        self.assertEqual(order["total_minor"], q["cart"]["total_minor"])
        self.assertEqual(order["tax_minor"], q["tax_minor"])
        with self.db.read_transaction() as c:
            red = c.execute("SELECT status, order_id, amount_minor FROM discount_code_redemptions").fetchall()
            sales = c.execute(
                "SELECT COALESCE(SUM(e.amount_minor),0) FROM ledger_entries e JOIN ledger_accounts a ON a.id=e.account_id "
                "JOIN ledger_transactions t ON t.id=e.transaction_id WHERE a.code='4010' AND t.reference=?",
                (f"order:{order['order_number']}",)).fetchone()[0]
            desc = c.execute("SELECT description FROM ledger_transactions WHERE reference=?",
                             (f"order:{order['order_number']}",)).fetchone()[0]
        self.assertEqual([(x["status"], x["order_id"], x["amount_minor"]) for x in red],
                         [("consumed", order["id"], q["code_discount_minor"])])
        self.assertEqual(sales, q["cart"]["subtotal_minor"])  # net revenue, same as 60Coin / recurring
        self.assertIn("TEST10", desc)
        debit, credit = self.trial_balance()
        self.assertEqual(debit, credit)


class RulesTest(DiscountCodeTestBase):
    def _err(self, r):
        return r.get_json()["error"]["code"]

    def test_min_subtotal_dates_unknown(self):
        headers = self.cart()
        gross = self.quote(headers)["cart"]["subtotal_minor"]
        self.make_code("MIN1", min_subtotal_minor=gross + 1)
        self.make_code("LATER", starts_at=_ts(2), ends_at=_ts(5))
        self.assertEqual(self._err(self.apply(headers, "MIN1")), "discount_code_min_subtotal")
        self.assertEqual(self._err(self.apply(headers, "LATER")), "discount_code_not_started")
        self.assertEqual(self._err(self.apply(headers, "NOPE99")), "discount_code_not_found")
        self.assertEqual(self.apply(headers, "!!").status_code, 422)
        self.assertEqual(self.quote(headers)["code_discount_minor"], 0)

    def test_persian_digits_are_normalised(self):
        self.make_code("YALDA1405")
        headers = self.cart()
        self.assertEqual(self.apply(headers, " yalda۱۴۰۵ ").status_code, 200)
        self.assertGreater(self.quote(headers)["code_discount_minor"], 0)

    def test_per_user_and_total_limits(self):
        self.make_code("ONCE", max_total_uses=2, max_uses_per_user=1)
        a = self.cart()
        self.apply(a, "ONCE")
        self.assertEqual(self.checkout(a).status_code, 201)
        kettle = self.product("appliance-kettle-2l")
        self.add_to_cart(a, kettle["id"], 1)
        self.assertEqual(self._err(self.apply(a, "ONCE")), "discount_code_user_limit")
        b = self.cart()
        self.apply(b, "ONCE")
        self.assertEqual(self.checkout(b).status_code, 201)
        c = self.cart()
        self.assertEqual(self._err(self.apply(c, "ONCE")), "discount_code_exhausted")

    def test_disabled_after_apply_refuses_checkout_no_silent_full_price(self):
        code = self.make_code()
        headers = self.cart()
        self.apply(headers, "TEST10")
        r = self.client.post(f"/api/v1/admin/discount-codes/{code['id']}/disable", headers=self.admin_headers())
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()["discount_code"]["status"], "disabled")
        q = self.quote(headers)
        self.assertEqual(q["code_discount_minor"], 0)
        self.assertEqual(q["discount_code"]["issue"], "discount_code_inactive")
        r = self.checkout(headers)
        self.assertEqual(r.status_code, 409)
        self.assertEqual(self._err(r), "discount_code_inactive")
        # removing the code lets the customer pay the (now shown) full price
        self.assertEqual(self.client.delete("/api/v1/cart/discount-code", headers=headers).status_code, 200)
        self.assertEqual(self.checkout(headers).status_code, 201)

    def test_never_applies_in_staff_cart(self):
        self.make_code()
        _org, _admin_h, _admin, employee = self.org_fixture()
        headers = {**employee["headers"], "X-Shopping-Mode": "staff"} if "headers" in employee else None
        if headers is None:
            self.skipTest("org_fixture does not expose employee headers")
        kettle = self.product("appliance-kettle-2l")
        self.set_stock(kettle["id"], 5)
        self.client.post("/api/v1/cart/items", json={"product_id": kettle["id"], "quantity": 1}, headers=headers)
        r = self.client.post("/api/v1/cart/discount-code", json={"code": "TEST10"}, headers=headers)
        self.assertEqual(r.status_code, 422)
        self.assertEqual(self._err(r), "discount_personal_only")
        with self.db.read_transaction() as c:  # even a code forced onto a staff cart is worth nothing
            uid = c.execute("SELECT id FROM users WHERE email=?", (employee["email"],)).fetchone()["id"]
            cid = c.execute("SELECT id FROM carts WHERE user_id=? AND shopping_mode='staff' AND status='active'",
                            (uid,)).fetchone()["id"]
        with self.db.write_transaction() as c:
            c.execute("UPDATE carts SET discount_code_id=(SELECT id FROM discount_codes WHERE code='TEST10') WHERE id=?",
                      (cid,))
        r = self.client.get("/api/v1/checkout/quote", headers=headers)
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertEqual(r.get_json()["code_discount_minor"], 0)


class AdminAndSafetyTest(DiscountCodeTestBase):
    def test_admin_validation_list_and_no_delete(self):
        h = self.admin_headers()
        bad = [{"code": "P1", "kind": "percent", "percent_bps": 1000, "max_discount_minor": 1, "ends_at": _ts(3)},
               {"code": "PCT2", "kind": "percent", "percent_bps": 1000, "ends_at": _ts(3)},  # no cap
               {"code": "PCT3", "kind": "percent", "percent_bps": 20000, "max_discount_minor": 1, "ends_at": _ts(3)},
               {"code": "FIX1", "kind": "fixed", "amount_minor": 10},  # no end date
               {"code": "FIX2", "kind": "fixed", "amount_minor": 10, "starts_at": _ts(3), "ends_at": _ts(1)}]
        for body in bad:
            self.assertEqual(self.client.post("/api/v1/admin/discount-codes", json=body, headers=h).status_code, 422, body)
        self.make_code()
        self.assertEqual(self.client.post("/api/v1/admin/discount-codes", headers=h, json={
            "code": "test10", "kind": "fixed", "amount_minor": 5, "ends_at": _ts(2)}).status_code, 409)
        listing = self.client.get("/api/v1/admin/discount-codes", headers=h).get_json()
        self.assertEqual(listing["total"], 1)
        self.assertTrue(listing["enabled"])
        _, customer = self.new_customer()
        self.assertEqual(self.client.get("/api/v1/admin/discount-codes", headers=customer).status_code, 403)
        with self.assertRaises(Exception):
            with self.db.write_transaction() as c:
                c.execute("DELETE FROM discount_codes")

    def test_failed_attempts_are_rate_limited_per_user(self):
        headers = self.cart()
        for i in range(discount_code_service.FAILED_APPLY_LIMIT):
            self.assertEqual(self.apply(headers, f"WRONG{i:02d}").status_code, 404)
        self.assertEqual(self.apply(headers, "WRONG99").status_code, 429)
        other = self.cart()  # another customer is not affected
        self.assertEqual(self.apply(other, "WRONG99").status_code, 404)
