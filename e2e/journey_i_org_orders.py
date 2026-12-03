"""Journey I (API, organization buying): employee purchase request → approval rules → org admin converts to an
organization order (pre-funded credit) → invoice/statement; prepayment policy → staged payment confirm.

[TEST ONLY] Isolated E2E DB, seeded demo organization «پارس فناوری» (seed.py). Labels: "E2E".
"""
import datetime, json, os, sys, time, uuid
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *  # noqa: F401,F403

TS = str(int(time.time()))[-6:]
key = lambda p: {"Idempotency-Key": f"e2e-{p}-{uuid.uuid4().hex[:8]}"}
ADM, EMP, PERS = (token_for("hr@parsco.ir", "Hr!23456789"), token_for("alice@parsco.ir", "Alice!23456"),
                  token_for("demo@60online.ir", "Demo!2345"))
ORG = api("GET", "/organizations", token=ADM)[1]["items"][0]["id"]
c = db()
# offer the order will use: an active, fresh offer on the paper SKU from a seeded contracted supplier
off = c.execute("""SELECT so.id, so.selling_price_minor FROM seller_offers so JOIN products p ON p.id=so.product_id
                   WHERE p.slug='office-paper-a4-carton' AND so.status='active' AND so.supplier_id<=8
                   AND so.stock_quantity-so.stock_reserved>=5 ORDER BY so.selling_price_minor LIMIT 1""").fetchone()
step("precondition: paper offer with stock", off is not None, dict(off) if off else None)


def make_pr(qty, title):
    s, r = api("POST", f"/orgs/{ORG}/procurement/requests", {
        "title": f"{title} E2E {TS}", "delivery_province": "تهران", "delivery_city": "تهران",
        "delivery_address": "نشانی آزمون E2E",
        "items": [{"free_text_description": "کاغذ A4 (آزمون)", "quantity": qty, "unit": "کارتن",
                   "estimated_unit_price_minor": off["selling_price_minor"] * 2}]}, token=EMP)
    pr = (r or {}).get("purchase_request", r) if s in (200, 201) else None
    return s, r, pr


s, r, pr = make_pr(2, "درخواست خرید")
step("employee creates purchase request", pr is not None and pr.get("id"), f"{s} {str(r)[:160]}")
if not pr:
    summary("I"); sys.exit(0)
s, r = api("POST", f"/orgs/{ORG}/purchase-requests/{pr['id']}/submit-with-rules", {}, token=EMP)
step("employee submits (approval rules)", s == 200, f"{s} {str(r)[:160]}")
status = (r or {}).get("purchase_request", {}).get("status") if s == 200 else None
if status != "approved":
    s, r = api("POST", f"/orgs/{ORG}/procurement/requests/{pr['id']}/approve", {"action": "approve"}, token=EMP)
    step("employee cannot approve own request", s in (403, 409), f"{s}")
    s, r = api("POST", f"/orgs/{ORG}/procurement/requests/{pr['id']}/approve", {"action": "approve"}, token=ADM)
    step("org admin approves", s == 200, f"{s} {str(r)[:160]}")
item_id = c.execute("SELECT id FROM purchase_request_items WHERE purchase_request_id=?", (pr["id"],)).fetchone()[0]
body = {"purchase_request_id": pr["id"], "lines": [{"purchase_request_item_id": item_id, "offer_id": off["id"]}],
        "recipient": {"name": "واحد تدارکات آزمون", "phone": "02112345678"}, "po_reference": f"PO-E2E-{TS}"}
s, r = api("POST", f"/orgs/{ORG}/orders", body, token=EMP, headers=key("oo"))
step("plain employee cannot convert to an org order", s in (403, 404), f"{s}")
k = key("oo")
s, r = api("POST", f"/orgs/{ORG}/orders", body, token=ADM, headers=k)
order = (r or {}).get("order") if s == 201 else None
step("org admin converts PR → organization order", order is not None, f"{s} {str(r)[:200]}")
if order:
    step("org order totals add up (subtotal + shipping + VAT)", order["total_minor"] == order["subtotal_minor"]
         + order["shipping_fee_minor"] + order["tax_minor"], {x: order.get(x) for x in ("subtotal_minor", "shipping_fee_minor", "tax_minor", "total_minor", "status", "credit_minor", "cash_minor")})
    s2, r2 = api("POST", f"/orgs/{ORG}/orders", body, token=ADM, headers=k)
    step("idempotent replay returns same order", s2 == 200 and r2["order"]["id"] == order["id"], f"{s2}")
    s, r = api("GET", f"/orgs/{ORG}/orders/{order['id']}/invoice", token=ADM)
    inv = (r or {}).get("invoice", {}) if s == 200 else {}
    step("org invoice/proforma with number + PO reference", inv.get("invoice_number") and inv.get("po_reference") == f"PO-E2E-{TS}",
         {x: inv.get(x) for x in ("invoice_number", "po_reference", "total_minor", "tax_minor")})
    s, r = api("GET", f"/orgs/{ORG}/orders/{order['id']}/invoice", token=PERS)
    step("personal user cannot read org invoice", s in (403, 404), f"{s}")
    month = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m")
    s, r = api("GET", f"/orgs/{ORG}/statement?month={month}", token=ADM)
    step("org statement lists the order", s == 200 and any(o.get("po_reference") == f"PO-E2E-{TS}" for o in r.get("orders", [])),
         f"{s} {str(r.get('totals') if s == 200 else r)[:150]}")
    # personal panel must not show the organization order
    for m in ("personal", "staff"):
        s, raw = api("GET", f"/orders?shopping_mode={m}", token=EMP, raw=True)
        step(f"org order not in the employee's {m} order list", isinstance(raw, bytes) and order["order_number"].encode() not in raw, f"{s}")

# staged (pre)payment
s, r = api("GET", f"/orgs/{ORG}/buying-policy", token=ADM)
prev = (r or {}).get("policy", r) if s == 200 else {}
step("org buying policy readable", s == 200, f"{s} {str(r)[:150]}")
s, r = api("PUT", f"/orgs/{ORG}/buying-policy", {"payment_method": "prepayment", "prepayment_bps": 3000}, token=ADM)
step("org admin sets 30% prepayment", s == 200, f"{s} {str(r)[:150]}")
s, r, pr2 = make_pr(1, "پیش‌پرداخت")
if pr2:
    api("POST", f"/orgs/{ORG}/purchase-requests/{pr2['id']}/submit-with-rules", {}, token=EMP)
    if c.execute("SELECT status FROM purchase_requests WHERE id=?", (pr2["id"],)).fetchone()[0] != "approved":
        api("POST", f"/orgs/{ORG}/procurement/requests/{pr2['id']}/approve", {"action": "approve"}, token=ADM)
    it2 = c.execute("SELECT id FROM purchase_request_items WHERE purchase_request_id=?", (pr2["id"],)).fetchone()[0]
    s, r = api("POST", f"/orgs/{ORG}/orders", {"purchase_request_id": pr2["id"], "lines": [{"purchase_request_item_id": it2, "offer_id": off["id"]}],
                                                "recipient": {"name": "تدارکات آزمون", "phone": "02112345678"}}, token=ADM, headers=key("oo2"))
    o2 = (r or {}).get("order") if s == 201 else None
    step("prepayment order is pending with 30% cash part", o2 is not None and o2["status"] == "pending"
         and o2["cash_minor"] == o2["total_minor"] * 3000 // 10000, f"{s} {str(r)[:200]}")
    if o2:
        s, r = api("POST", f"/orgs/{ORG}/orders/{o2['id']}/confirm-payment", {"reference": f"BANK-E2E-{TS}"}, token=EMP)
        step("employee cannot confirm org payment", s in (403, 404), f"{s}")
        s, r = api("POST", f"/orgs/{ORG}/orders/{o2['id']}/confirm-payment", {"reference": f"BANK-E2E-{TS}"}, token=ADM)
        step("org admin confirms prepayment → paid, dispatched to seller", s == 200 and r["order"]["status"] == "paid"
             and len(r["order"]["fulfillment_orders"]) >= 1, f"{s} {str(r)[:160]}")
api("PUT", f"/orgs/{ORG}/buying-policy", {"payment_method": prev.get("payment_method", "credit") or "credit",
                                          "prepayment_bps": prev.get("prepayment_bps", 0) or 0}, token=ADM)

unb = c.execute("""SELECT transaction_id FROM ledger_entries GROUP BY transaction_id
                   HAVING SUM(CASE WHEN direction='debit' THEN amount_minor ELSE -amount_minor END) != 0""").fetchall()
step("ledger still balanced after org orders", not unb, f"unbalanced={len(unb)}")
summary("I")
