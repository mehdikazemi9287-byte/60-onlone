"""Owner's tables: group-purchase discount with payer roles, club rewards, missions and wheel (0116)."""
import uuid
from datetime import timedelta

from app.services import loyalty_service
from app.services.site_ops_service import iso, now
from tests.base import AppTestCase
from tests.test_w3_orgcat import OrgcatBase


class GroupDiscountTests(OrgcatBase):
    def setUp(self):
        super().setUp()
        self.make_pack("yalda-a")
        self.org = self.create_organization()
        boss, _ = self.make_org_admin(self.org["id"])
        self.open_program(self.org["id"], boss, ["yalda-a"])
        self.alice, self.bob = (self.add_employee(self.org["id"], boss)["headers"] for _ in range(2))
        self.admin = self.admin_headers()

    def call(self, http, path, h, **body):
        r = getattr(self.client, http)("/api/v1" + path, headers=h, **({"json": body} if http != "get" else {}))
        return r.status_code, r.get_json()

    def tier(self, units, bps, payers):
        return self.call("post", "/admin/group-discounts/tiers", self.admin, min_units=units, percent_bps=bps, payers=[{"payer_id": p, "share_bps": s} for p, s in payers])

    def locked_group(self, a, b):
        g = self.call("post", "/me/group-orders", self.alice, title="خرید یلدا")[1]
        g = g.get("group", g)
        self.call("post", "/me/group-orders/join", self.bob, code=g["invite_code"])
        for h, q in ((self.alice, a), (self.bob, b)):
            s, r = self.call("put", f"/me/group-orders/{g['id']}/items", h, pack_slug="yalda-a", quantity=q)
            self.assertEqual(s, 200, r)
        self.open_view = r.get("group", r)
        self.assertEqual(self.call("post", f"/me/group-orders/{g['id']}/lock", self.alice)[0], 200)
        return g["id"]

    def quote(self, h):
        return self.call("post", "/checkout/quote", h, shopping_mode="staff")

    def pay(self, h):
        r = self.client.post("/api/v1/checkout", headers={**h, "Idempotency-Key": uuid.uuid4().hex}, json={"shipping_address": self.DEFAULT_ADDRESS, "shopping_mode": "staff"})
        return r.status_code, r.get_json()

    def test_owner_table_sets_percent_and_payers_of_a_locked_group(self):
        self.assertEqual(self.tier(5, 1000, [(1, 6000)])[0], 422)  # shares must add up
        self.assertEqual(self.tier(5, 1000, [(1, 6000), (2, 4000)])[0], 200)
        self.assertEqual(self.tier(5, 500, [(1, 10000)])[0], 409)
        self.assertEqual(self.tier(100, 2000, [(1, 10000)])[0], 200)
        self.assertEqual(self.call("post", "/admin/group-discounts/payers", self.admin, title="برند")[1]["payers"][-1]["title"], "برند")
        self.assertEqual(self.call("get", "/admin/group-discounts", self.alice)[0], 403)
        gid = self.locked_group(2, 3)
        self.assertEqual(self.open_view["discount"]["percent_bps"], 1000)
        self.assertNotIn("payer", str(self.open_view["discount"]))
        tid = self.call("get", "/admin/group-discounts", self.admin)[1]["tiers"][0]["id"]
        self.call("put", f"/admin/group-discounts/tiers/{tid}", self.admin, min_units=5, percent_bps=5000, payers=[{"payer_id": 1, "share_bps": 10000}])
        self.assertEqual(self.call("post", f"/me/group-orders/{gid}/move-to-cart", self.bob)[0], 200)
        with self.db.read_transaction() as c:
            gross = sum(r["quantity"] * r["unit_price_minor"] for r in c.execute("SELECT i.* FROM cart_items i JOIN carts k ON k.id=i.cart_id JOIN staff_group_order_members m ON m.user_id=k.user_id WHERE m.is_organizer=0"))
            line = dict(c.execute("SELECT i.product_id, i.quantity, i.cart_id FROM cart_items i JOIN carts k ON k.id=i.cart_id JOIN staff_group_order_members m ON m.user_id=k.user_id WHERE m.is_organizer=0").fetchone())
        def set_qty(q):
            with self.db.write_transaction() as c:
                c.execute("UPDATE cart_items SET quantity=? WHERE cart_id=? AND product_id=?", (q, line["cart_id"], line["product_id"]))
        set_qty(line["quantity"] - 1)
        s, q = self.quote(self.bob)
        self.assertEqual((s, (q.get("quote") or q)["code_discount_minor"]), (200, 0), q)  # part of the share was dropped
        set_qty(line["quantity"])
        q = self.quote(self.bob)[1]
        q = q.get("quote") or q
        self.assertEqual(q["code_discount_minor"], gross // 10)  # the snapshot, not the edited 50 percent
        self.assertEqual(q["taxable_base_minor"], gross - gross // 10 + q["cart"]["shipping_fee_minor"])
        s, r = self.pay(self.bob)
        self.assertIn(s, (200, 201), r)
        with self.db.read_transaction() as c:
            o = c.execute("SELECT subtotal_minor, code_discount_minor, discount_code_id FROM orders ORDER BY id DESC LIMIT 1").fetchone()
            costs = [r["amount_minor"] for r in c.execute("SELECT amount_minor FROM group_discount_costs ORDER BY payer_id")]
        self.assertEqual((o["subtotal_minor"], o["code_discount_minor"], o["discount_code_id"]), (gross - gross // 10, gross // 10, None))
        self.assertEqual(costs, [gross // 10 * 6 // 10, gross // 10 - gross // 10 * 6 // 10])
        self.assertEqual(sum(x["amount_minor"] for x in self.call("get", "/admin/group-discounts", self.admin)[1]["costs"]), gross // 10)

    def test_no_table_means_no_discount(self):
        gid = self.locked_group(2, 3)
        self.assertIsNone(self.open_view["discount"])
        self.call("post", f"/me/group-orders/{gid}/move-to-cart", self.bob)
        q = self.quote(self.bob)[1]
        self.assertEqual((q.get("quote") or q)["code_discount_minor"], 0)


class ClubTests(AppTestCase):
    call = GroupDiscountTests.call

    def setUp(self):
        super().setUp()
        self.admin = self.admin_headers()
        _, self.me = self.new_customer()
        with self.db.read_transaction() as c:
            self.uid = c.execute("SELECT MAX(id) i FROM users").fetchone()["i"]

    def reward(self, **kw):
        s, r = self.call("post", "/admin/club/rewards", self.admin, **{"title": "مداد پاک‌کن", "kind": "item", "is_active": True, **kw})
        self.assertEqual(s, 200, r)
        return max(x["id"] for x in r["rewards"])

    def coins(self, n):
        with self.db.write_transaction() as c:
            loyalty_service.post_adjustment_conn(c, user_id=self.uid, amount_coins=n, order_id=None, idempotency_key=uuid.uuid4().hex, actor_user_id=None, note="آزمون")

    def test_buy_with_coins_respects_stock_and_cancel_returns_everything(self):
        rid = self.reward(cost_coins=30, stock=1)
        buy = lambda key, cost=30: self.call("post", f"/me/club/rewards/{rid}/redeem", self.me, request_id=key, cost_coins=cost)
        self.assertEqual(buy("aaaaaaaa")[0], 409)  # no coins; stock untouched
        self.coins(100)
        self.assertEqual(buy("bbbbbbbb", 10)[0], 409)
        self.assertEqual([buy("cccccccc")[1]["balance_coins"] for _ in range(2)], [70, 70])
        self.assertEqual(buy("dddddddd")[1]["error"]["code"], "reward_out_of_stock")
        w = self.call("get", "/admin/club", self.admin)[1]["wins"][0]
        self.assertEqual(self.call("post", f"/admin/club/wins/{w['id']}", self.me, status="delivered", note="پست شد")[0], 403)
        self.assertEqual(self.call("post", f"/admin/club/wins/{w['id']}", self.admin, status="cancelled", note="تمام شد")[1]["rewards"][0]["stock"], 1)
        self.assertEqual(self.call("get", "/me/club", self.me)[1]["balance_coins"], 100)
        self.assertEqual(self.call("post", f"/admin/club/wins/{w['id']}", self.admin, status="cancelled", note="دوباره")[0], 409)

    def test_wheel_daily_limit_and_shown_chances(self):
        put = lambda **kw: self.call("put", "/admin/club/settings", self.admin, **{"wheel_on": True, "spins_per_day": 2, "min_orders": 0, "blank_weight": 0, **kw})
        self.assertEqual(put()[0], 409)  # no prize yet
        self.reward(title="۵۰ کوین", kind="coins", coins_amount=50, wheel_weight=1, per_user_limit=1)
        self.assertEqual(put(blank_weight=3)[0], 200)
        self.assertEqual([x["chance"] for x in self.call("get", "/me/club", self.me)[1]["wheel"]["slices"]], [25.0, 75.0])
        put()
        s, r = self.call("post", "/me/club/spin", self.me)
        self.assertEqual((s, r["won"]["title"], r["club"]["balance_coins"]), (200, "۵۰ کوین", 50))
        self.assertEqual(self.call("post", "/me/club/spin", self.me)[1]["error"]["code"], "wheel_off")  # his share of the only prize is used
        self.reward(title="ماشین", wheel_weight=1)
        self.assertEqual(self.call("post", "/me/club/spin", self.me)[1]["won"]["title"], "ماشین")
        self.assertEqual(self.call("post", "/me/club/spin", self.me)[1]["error"]["code"], "no_spins_left")
        put(min_orders=1)
        self.assertEqual(self.call("post", "/me/club/spin", self.me)[1]["error"]["code"], "wheel_needs_order")

    def test_mission_counts_delivered_orders_and_pays_once(self):
        rid, t = self.reward(), now()
        s, r = self.call("post", "/admin/club/missions", self.admin, title="یک خرید", metric="orders", target=1, reward_id=rid, starts_at=iso(t - timedelta(days=1)), ends_at=iso(t + timedelta(days=1)), is_active=True)
        self.assertEqual(s, 200, r)
        mid = r["missions"][0]["id"]
        claim = lambda: self.call("post", f"/me/club/missions/{mid}/claim", self.me)
        self.assertEqual(claim()[1]["error"]["code"], "mission_incomplete")
        kettle = self.product("appliance-kettle-2l")
        self.set_stock(kettle["id"], 5)
        self.client.post("/api/v1/cart/items", json={"product_id": kettle["id"], "quantity": 1}, headers=self.me)
        self.assertIn(self.checkout(self.me).status_code, (200, 201))
        self.assertEqual(claim()[1]["error"]["code"], "mission_incomplete")
        with self.db.write_transaction() as c:
            c.execute("UPDATE orders SET status='delivered' WHERE user_id=?", (self.uid,))
        s, r = claim()
        self.assertEqual((s, r["missions"][0]["claimed"], r["wins"][0]["title"]), (200, True, "مداد پاک‌کن"), r)
        self.assertEqual(claim()[1]["error"]["code"], "already_claimed")
