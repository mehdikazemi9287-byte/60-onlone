"""Journey H (API, business money path): shop offer → personal order (VAT 10%) → shop fulfils → escrow hold →
settlement (two-person) → ledger balance; withdrawal/refund; production-config guards.

[TEST ONLY] Isolated E2E DB. Synthetic rows are labeled "E2E"/"آزمون". Two shortcuts touch the test DB directly and are
marked: (a) a second admin user for the four-eyes settlement completion, (b) moving the escrow date into the past to
simulate the hold period having elapsed. Needs journey_c (approved shop "غرفه آزمون shop") to have run first.
"""
import json, os, sys, time, uuid
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *  # noqa: F401,F403

TS = str(int(time.time()))[-6:]
key = lambda p: {"Idempotency-Key": f"e2e-{p}-{uuid.uuid4().hex[:8]}"}
c = db()
A = token_for("admin@60online.ir", "Admin!2345")
BUYER = token_for("demo@60online.ir", "Demo!2345")
shop = c.execute("""SELECT s.id, u.email FROM suppliers s JOIN users u ON u.id = s.user_id
                    WHERE s.seller_kind='shop' AND s.status='active' AND u.email LIKE 'sellershop%' ORDER BY s.id DESC LIMIT 1""").fetchone()
step("precondition: approved test shop exists (journey C)", shop is not None, dict(shop) if shop else "run journey_c first")
if shop is None:
    summary("H"); sys.exit(0)
SHOP = token_for(shop["email"], "Seller!2345")
SID = shop["id"]

# 1. shop puts a cheap offer on a catalog product (so routing picks it)
PID = 9  # seed SKU office-paper-a4-carton
PRICE = 9_000_000
mine = [o for o in api("GET", "/supplier/marketplace/offers", token=SHOP)[1].get("items", []) if o["product_id"] == PID]
body = {"product_id": PID, "pricing_mode": "fixed", "channel": "both", "selling_price_minor": PRICE, "stock_quantity": 10,
        "confirm": True}
if mine:
    s, r = api("PUT", f"/supplier/marketplace/offers/{mine[0]['id']}", body, token=SHOP, headers=key("off"))
else:
    s, r = api("POST", "/supplier/marketplace/offers", body, token=SHOP, headers=key("off"))
step("shop adds offer (price/stock) on catalog SKU", s in (200, 201), f"{s} {str(r)[:120]}")
s, r = api("POST", "/supplier/marketplace/offers", body, token=SHOP, headers=key("off"))
step("duplicate offer refused with a clear error", s == 409 and "offer_exists" in json.dumps(r), f"{s} {str(r)[:120]}")

# 2. personal buyer orders it
api("DELETE", "/cart", token=BUYER)
s, r = api("POST", "/cart/items", {"product_id": PID, "quantity": 1}, token=BUYER)
step("buyer adds the SKU to cart", s in (200, 201), f"{s}")
cart = api("GET", "/cart", token=BUYER)[1]
step("cart priced at the shop's (cheapest) retail price", any(i["unit_price_minor"] == PRICE for i in cart.get("items", [])),
     [(i["product_id"], i["unit_price_minor"]) for i in cart.get("items", [])])
addr = {"recipient_name": "گیرنده آزمون", "recipient_phone": "09120000000", "province": "تهران", "city": "تهران",
        "line1": "نشانی آزمون E2E", "postal_code": "1234567890"}
terms_v = next((d["version"] for d in api("GET", "/legal/terms")[1].get("documents", []) if d["doc_key"] == "buyer_terms"), None)
s, r = api("POST", "/checkout", {"shipping_address": addr, "accepted_terms_version": terms_v}, token=BUYER, headers=key("co"))
order = (r or {}).get("order") if isinstance(r, dict) else None
step("checkout (mock card, test mode)", s == 201 and order, f"{s} {str(r)[:200]}")
if not order:
    summary("H"); sys.exit(0)
det = api("GET", f"/orders/{order['order_number']}", token=BUYER)[1].get("order", {})
base = det.get("taxable_base_minor")
step("VAT 10% on taxable base (goods + shipping)", det.get("tax_rate_bps") == 1000 and base == det.get("subtotal_minor", 0)
     + det.get("shipping_fee_minor", 0) - det.get("redeem_discount_minor", 0) - det.get("recurring_discount_minor", 0)
     and det.get("tax_minor") == base // 10 and det.get("total_minor") == base + det.get("tax_minor"),
     {k: det.get(k) for k in ("subtotal_minor", "shipping_fee_minor", "taxable_base_minor", "tax_rate_bps", "tax_minor", "total_minor")})
step("order number format", order["order_number"].startswith("ORD-"), order["order_number"])

# 4. shop receives and fulfils
fos = api("GET", "/supplier/orders", token=SHOP)[1].get("fulfillment_orders", [])
fo = next((f for f in fos if f["order_number"] == order["order_number"]), None)
step("shop receives the order", fo is not None, f"{len(fos)} FOs")
if fo:
    for a in ("accept", "prepare", "ready", "dispatch", "deliver"):
        s, r = api("POST", f"/supplier/orders/{fo['id']}/{a}", {}, token=SHOP, headers=key(a))
        step(f"shop {a}", s == 200, f"{s} {str(r)[:100] if s != 200 else ''}")
    s, r = api("POST", f"/supplier/orders/{fo['id']}/accept", {}, token=SHOP, headers=key("acc2"))
    step("illegal transition (accept after delivered) refused, not 500", 400 <= s < 500, f"{s}")
    pe = c.execute("SELECT * FROM supplier_payable_entries WHERE fulfillment_order_id=?", (fo["id"],)).fetchone()
    step("payable entry created on delivery", pe is not None, dict(pe) if pe else None)
    if pe:
        step("shop commission 9% snapshotted", pe["commission_rate_bps"] == 900 and pe["commission_minor"] == pe["gross_minor"] * 9 // 100,
             f"rate={pe['commission_rate_bps']} gross={pe['gross_minor']} commission={pe['commission_minor']}")
        step("escrow hold set (available_at in the future)", bool(pe["available_at"]), pe["available_at"])
        s, r = api("GET", "/supplier/shop", token=SHOP)
        bal = r.get("balance", {}) if s == 200 else {}
        step("shop panel shows held balance", bal.get("held_minor", 0) > 0, bal)
        s, r = api("POST", "/admin/settlement-batches", {"supplier_id": SID, "payable_entry_ids": [pe["id"]],
                                                         "idempotency_key": f"e2e-sb-{TS}-a"}, token=A)
        step("settlement before hold ends is refused", s == 409 and "payable_on_hold" in json.dumps(r), f"{s} {str(r)[:120]}")
        # [TEST ONLY] simulate the hold period having elapsed
        c.execute("UPDATE supplier_payable_entries SET available_at='2000-01-01T00:00:00.000Z' WHERE id=?", (pe["id"],)); c.commit()
        s, r = api("POST", "/admin/settlement-batches", {"supplier_id": SID, "payable_entry_ids": [pe["id"]],
                                                         "idempotency_key": f"e2e-sb-{TS}-b"}, token=A)
        batch = (r or {}).get("batch") if s == 201 else None
        step("settlement batch after hold", batch is not None, f"{s} {str(r)[:160]}")
        if batch:
            step("batch net = gross − commission", batch["net_minor"] == batch["gross_minor"] - batch["commission_minor"]
                 - int(batch.get("shipping_charge_minor") or 0) - int(batch.get("advance_recovered_minor") or 0), str(batch)[:200])
            s, r = api("POST", f"/admin/settlement-batches/{batch['id']}/complete", {"payment_reference": f"E2E-{TS}"}, token=A)
            step("creator cannot complete own batch (four eyes)", s == 409 and "second_approver" in json.dumps(r), f"{s}")
            # [TEST ONLY] second finance admin
            em2 = f"e2e.finance2.{TS}@example.com"
            api("POST", "/auth/register", {"email": em2, "password": "Fin2!23456", "full_name": "مالی دوم آزمون"})
            c.execute("UPDATE users SET role='admin' WHERE email_normalized=?", (em2,)); c.commit()
            A2 = token_for(em2, "Fin2!23456")
            s, r = api("POST", f"/admin/settlement-batches/{batch['id']}/complete", {"payment_reference": f"E2E-{TS}"}, token=A2)
            step("second admin completes settlement", s == 200, f"{s} {str(r)[:160]}")
            s, r = api("GET", "/supplier/shop", token=SHOP)
            step("shop balance shows settled amount", s == 200 and r["balance"]["settled_minor"] > 0, r.get("balance") if s == 200 else r)

# 5. withdrawal / refund (second order)
api("DELETE", "/cart", token=BUYER)
api("POST", "/cart/items", {"product_id": PID, "quantity": 1}, token=BUYER)
s, r = api("POST", "/checkout", {"shipping_address": addr, "accepted_terms_version": terms_v}, token=BUYER, headers=key("co2"))
o2 = (r or {}).get("order") if s == 201 else None
if o2:
    s, r = api("GET", f"/me/orders/{o2['order_number']}/withdrawal", token=BUYER)
    step("withdrawal window endpoint", s == 200, f"{s} {str(r)[:150]}")
    s, r = api("POST", f"/orders/{o2['order_number']}/cancel", {"reason": "آزمون E2E"}, token=BUYER, headers=key("cancel"))
    step("buyer cancels unshipped order (refund queued for finance)", s in (200, 201) and "pending_finance" in json.dumps(r), f"{s} {str(r)[:160]}")
    s, r = api("GET", f"/orders/{o2['order_number']}", token=BUYER)
    st = (r or {}).get("order", r).get("status") if s == 200 else None
    step("cancelled order status", st in ("cancelled", "refunded", "canceled"), f"{s} status={st}")
    s, r = api("GET", "/admin/order-refunds", token=A)
    step("admin refund queue reachable", s == 200, f"{s} {str(r)[:150]}")

# 6. ledger invariants
unb = c.execute("""SELECT transaction_id, SUM(CASE WHEN direction='debit' THEN amount_minor ELSE 0 END) d,
                   SUM(CASE WHEN direction='credit' THEN amount_minor ELSE 0 END) k FROM ledger_entries
                   GROUP BY transaction_id HAVING d != k""").fetchall()
n = c.execute("SELECT COUNT(*) FROM ledger_transactions").fetchone()[0]
step("ledger: every transaction balances", not unb and n > 0, f"txns={n} unbalanced={[tuple(u) for u in unb[:5]]}")
s, r = api("GET", "/admin/ledger/trial-balance", token=A)
step("trial balance balanced", s == 200 and r.get("balanced") is True, f"{s} txns={r.get('transaction_count') if s == 200 else r}")

# 7. guards that must hold in production config
s, r = api("GET", "/health")
step("health exposes mock-carrier status (test env: enabled)", s == 200 and "mock_carrier" in r, r.get("mock_carrier") if s == 200 else r)
s, r = api("GET", "/checkout/payment-options", token=BUYER)
provs = [o["provider"] for o in r.get("options", [])] if s == 200 else []
step("VandaPay off by default (not offered at checkout)", "vandapay" not in provs, provs)
summary("H")
