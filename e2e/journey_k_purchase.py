"""Journey K (e2e-purchase, 2026-12-13): full test purchase on a store priced through the real admin/supplier path
(e2e/purchase_setup.py). Roles: personal customer (UI), bulk buyer (UI), organization procurement agent (UI+API),
admin (UI+API). Checks stock, price, 10% VAT, ledger balance, 60coin, notifications and separate carts per mode.

[TEST ONLY] isolated temp DB (E2E_DIR). Users/products carry «آزمون E2E». Part selection: argv (default all).
"""
import json, os, re, sys, time, uuid
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *  # noqa: F401,F403

S = json.load(open(f"{E2E_DIR}/setup.json"))
PARTS = set(sys.argv[1:]) or {"personal", "bulk", "org", "admin", "relations"}
PW = "E2E-Pass!23456"
TS = str(int(time.time()))[-6:]
EMAIL = os.environ.get("E2E_CUST") or f"e2e-cust{TS}@test.local"
P1, P2, P3 = S["products"]
O1, O2, O3 = S["offers"]
K = lambda: {"Idempotency-Key": "e2e-" + uuid.uuid4().hex}
STATE = {}
sp = lambda page, name: (shot(page, "K_" + name), page)[0]


_browser = browser


def browser(p, mobile=True):  # noqa: F811 — same as common.browser, plus: block every non-local host (Google sign-in script etc.)
    b, ctx, page = _browser(p, mobile)
    ctx.route(re.compile(r"^https?://(?!127\.0\.0\.1)"), lambda r: r.abort())
    page.set_default_timeout(60000)
    return b, ctx, page


DISC = lambda o: o["redeem_discount_minor"] + o["recurring_discount_minor"] + o["code_discount_minor"]


def stock(offer_id):
    r = db().execute("SELECT stock_quantity, stock_reserved FROM seller_offers WHERE id=?", (offer_id,)).fetchone()
    return r["stock_quantity"], r["stock_reserved"]


def ledger_unbalanced():
    return db().execute("""SELECT COUNT(*) FROM (SELECT transaction_id FROM ledger_entries GROUP BY transaction_id
               HAVING SUM(CASE WHEN direction='debit' THEN amount_minor ELSE -amount_minor END) != 0)""").fetchone()[0]


def personal(p):
    b, ctx, page = browser(p, mobile=os.environ.get("E2E_DESKTOP") != "1")
    # 1 register
    page.goto(BASE + "/register", wait_until="networkidle")
    try:
        page.fill("input[placeholder='نام و نام خانوادگی']", "مشتری آزمون E2E")
        page.fill("input[type=email]", EMAIL)
        if page.locator("input[type=tel]").count():
            page.fill("input[type=tel]", "0912" + TS + "9")
        pws = page.locator("input[type=password]")
        for i in range(pws.count()):
            pws.nth(i).fill(PW)
        for cb in page.locator("input[type=checkbox]").all():
            cb.check()
        sp(page, "01_register_filled")
        page.locator("form button[type=submit]").last.click()
        page.wait_for_function("() => !!localStorage.getItem('60online_token')", timeout=15000)
        step("personal: register (UI)", True, page.url)
    except Exception as e:
        sp(page, "01_register_fail")
        step("personal: register (UI)", False, repr(e)[:200])
        if not login_ui(page, EMAIL, PW):
            api("POST", "/auth/register", {"email": EMAIL, "password": PW, "full_name": "مشتری آزمون E2E"})
            login_ui(page, EMAIL, PW)
    tok = page.evaluate("() => localStorage.getItem('60online_token')")
    STATE["cust_token"] = tok
    # 2 search
    visit(page, "/search?q=" + "پسته", "personal: search")
    sp(page, "02_search")
    body = page.inner_text("body")
    step("personal: search finds priced product", "پسته اکبری آزمون" in body, re.findall(r"[۰-۹0-9٬,]{5,} ?(?:تومان|ریال)", body)[:3])
    # 3 product page
    visit(page, f"/products/{P1['slug']}", "personal: product page")
    sp(page, "03_product")
    body = page.inner_text("body")
    # 4,500,000 IRR net → 4,950,000 IRR incl. VAT → 495,000 Toman
    step("personal: product shows VAT-incl price (495,000 تومان)", "۴۹۵٬۰۰۰" in body or "495,000" in body or "۴۹۵,۰۰۰" in body,
         re.findall(r"[۰-۹0-9٬,]{5,}[^\n]{0,12}", body)[:6])
    s0 = stock(O1["id"])
    try:
        page.get_by_role("button", name=re.compile("افزودن به سبد")).first.click()
        page.wait_for_timeout(2000)
        s, cart = api("GET", "/cart", token=tok)
        step("personal: add to cart (UI)", s == 200 and any(i.get("product_id") == P1["sku_id"] for i in cart.get("items", [])),
             f"items={[(i.get('product_id'), i.get('quantity')) for i in cart.get('items', [])]}")
    except Exception as e:
        step("personal: add to cart (UI)", False, repr(e)[:200])
    sp(page, "04_added")
    # 4 pack builder → confirm pack
    visit(page, "/pack-builder", "personal: pack builder")
    sp(page, "05_packbuilder")
    STATE["pack_ok"] = False
    try:
        page.get_by_role("button", name=re.compile("انتخاب دستی")).first.click(); page.wait_for_timeout(2500)
        sp(page, "05b_packbuilder_open")
        n_before = len(api("GET", "/cart", token=tok)[1].get("items", []))
        for nm in (P2["name"], P3["name"]):
            add = page.get_by_role("button", name=f"افزودن {nm} به پک")
            if add.count() == 0:
                page.fill("input[type=search], input[placeholder*='جست']", nm.split()[0]); page.wait_for_timeout(2000)
            page.get_by_role("button", name=f"افزودن {nm} به پک").first.click(); page.wait_for_timeout(800)
        sp(page, "06_pack_items")
        page.get_by_role("button", name=re.compile("بررسی پک و ادامه")).first.click(); page.wait_for_timeout(2000)
        sp(page, "06b_pack_review")
        body = page.inner_text("body")
        STATE["pack_review_prices"] = re.findall(r"[۰-۹٬]{5,} تومان", body)[:8]
        page.get_by_role("button", name=re.compile("تأیید پک و افزودن به سبد")).first.click(); page.wait_for_timeout(3000)
        n_after = len(api("GET", "/cart", token=tok)[1].get("items", []))
        STATE["pack_ok"] = n_after > n_before
        step("personal: pack builder → confirm → items in cart", n_after > n_before, f"cart lines {n_before}→{n_after}")
    except Exception as e:
        sp(page, "07_pack_fail")
        step("personal: pack builder → confirm → items in cart", False, repr(e)[:200])
    # 5 cart
    visit(page, "/cart", "personal: cart")
    sp(page, "08_cart")
    s, q = api("GET", "/cart/summary", token=tok)
    STATE["cart_summary"] = q
    # 6 checkout with mock card
    visit(page, "/checkout", "personal: checkout")
    order_no = None
    try:
        inputs = page.locator("input.form-input, textarea.form-input")
        vals = ["مشتری آزمون E2E", "09121234567", "تهران", "تهران", "نشانی آزمون E2E، پلاک ۱", "1234567890"]
        for i in range(min(inputs.count(), len(vals))):
            if not inputs.nth(i).input_value():
                inputs.nth(i).fill(vals[i])
        save = page.locator("label:has-text('ذخیره') input[type=checkbox]")
        if save.count():
            save.first.check()
        sp(page, "09_checkout_address")
        terms_cb = "label:has(a:text('شرایط خرید')) input[type=checkbox]"
        for _ in range(5):
            if page.locator(terms_cb).count():
                break
            nxt = page.get_by_role("button", name=re.compile("^ادامه"))
            if nxt.count() == 0:
                break
            nxt.first.click(); page.wait_for_timeout(1500)
        sp(page, "10_checkout_confirm")
        body = page.inner_text("body")
        step("personal: checkout shows VAT line", "مالیات" in body, re.findall(r"مالیات[^\n]{0,40}", body)[:2])
        page.locator(terms_cb).first.check()
        page.get_by_role("button", name=re.compile("ثبت سفارش|پرداخت")).last.click()
        page.wait_for_timeout(5000)
        page.wait_for_load_state("networkidle")
        sp(page, "11_after_pay")
        row = db().execute("SELECT * FROM orders WHERE user_id=(SELECT id FROM users WHERE email_normalized=?) ORDER BY id DESC LIMIT 1", (EMAIL,)).fetchone()
        order_no = row["order_number"] if row else None
        step("personal: order placed with mock gateway", row is not None and row["status"] in ("paid", "confirmed", "processing"),
             {k: row[k] for k in ("order_number", "status", "subtotal_minor", "tax_minor", "shipping_fee_minor", "total_minor")} if row else page.url)
    except Exception as e:
        sp(page, "11_checkout_fail")
        step("personal: order placed with mock gateway", False, repr(e)[:200])
    STATE["order_no"] = order_no
    if order_no:
        o = db().execute("SELECT * FROM orders WHERE order_number=?", (order_no,)).fetchone()
        items = db().execute("SELECT * FROM order_items WHERE order_id=?", (o["id"],)).fetchall()
        sub = sum(i["unit_price_minor"] * i["quantity"] for i in items)
        STATE["order"] = dict(o)
        step("relations: subtotal = Σ offer price × qty", o["subtotal_minor"] == sub, f"subtotal={o['subtotal_minor']} Σ={sub}")
        step("relations: line price = supplier offer price", any(i["unit_price_minor"] == O1["price"] for i in items if i["product_id"] == P1["sku_id"]),
             [(i["product_id"], i["unit_price_minor"], i["quantity"]) for i in items])
        vat = o["taxable_base_minor"] // 10
        step("relations: VAT = 10% of taxable base (goods + shipping − discounts)", abs(o["tax_minor"] - vat) <= len(items)
             and o["taxable_base_minor"] == o["subtotal_minor"] + o["shipping_fee_minor"] - DISC(o),
             f"tax={o['tax_minor']} base={o['taxable_base_minor']} total={o['total_minor']}")
        step("relations: total = subtotal + shipping + VAT − discounts",
             o["total_minor"] == o["subtotal_minor"] + o["shipping_fee_minor"] + o["tax_minor"] - DISC(o),
             {k: o[k] for k in o.keys() if k.endswith("_minor")})
        s1 = stock(O1["id"])
        step("relations: stock reserved/decremented after order", s1 != s0, f"before={s0} after={s1}")
        STATE["stock_after_order"] = s1
        step("relations: ledger balanced after order", ledger_unbalanced() == 0, "")
        n = db().execute("SELECT COUNT(*) FROM ledger_entries WHERE transaction_id IN (SELECT id FROM ledger_transactions WHERE reference LIKE ?)", (f"%{order_no}%",)).fetchone()[0] if db().execute("SELECT 1 FROM sqlite_master WHERE name='ledger_transactions'").fetchone() else -1
        STATE["ledger_rows_order"] = n
        # 7 my account → order → cancel
        visit(page, "/orders", "personal: my orders")
        sp(page, "12_my_orders")
        step("personal: order listed in حساب من", order_no in page.inner_text("body"), order_no)
        visit(page, f"/orders/{order_no}", "personal: order detail")
        sp(page, "13_order_detail")
        btn = page.get_by_role("button", name=re.compile("لغو"))
        if btn.count():
            page.once("dialog", lambda d: d.accept())
            btn.first.click(); page.wait_for_timeout(1500)
            c2 = page.get_by_role("button", name=re.compile("تأیید|بله|لغو سفارش"))
            if c2.count() and c2.last.is_visible():
                c2.last.click(); page.wait_for_timeout(2500)
            sp(page, "14_cancelled")
        else:
            s, r = api("POST", f"/orders/{order_no}/cancel", {"reason": "آزمون E2E"}, token=tok)
            step("personal: cancel via API (no cancel button in UI)", s == 200, f"{s} {str(r)[:150]}")
        o2 = db().execute("SELECT status FROM orders WHERE order_number=?", (order_no,)).fetchone()
        step("personal: order cancelled", o2["status"] in ("cancelled", "canceled", "refund_pending", "refunded"), o2["status"])
        s2 = stock(O1["id"])
        step("relations: stock released after cancel", s2 == s0, f"before-order={s0} after-cancel={s2}")
        step("relations: ledger balanced after cancel", ledger_unbalanced() == 0, "")
        rf = db().execute("SELECT status, amount_minor FROM order_refunds WHERE order_id=(SELECT id FROM orders WHERE order_number=?)", (order_no,)).fetchall() \
            if db().execute("SELECT 1 FROM sqlite_master WHERE name='order_refunds'").fetchone() else []
        step("relations: refund record for paid+cancelled order", len(rf) > 0, [dict(r) for r in rf])
    # second order (kept, not cancelled) for the admin status flow and 60coin-on-delivery
    s, r = api("POST", "/cart/items", {"product_id": P2["sku_id"], "quantity": 2}, token=tok, headers=K())
    visit(page, "/checkout", "personal: checkout #2")
    try:
        inputs = page.locator("input.form-input, textarea.form-input")
        saved = page.locator("fieldset:has(legend:text('نشانی‌های ذخیره‌شده')) input[type=radio]")
        step("personal: checkout #2 offers the saved address (address book)", saved.count() > 0 and saved.first.is_checked(), f"saved={saved.count()}")
        terms_cb = "label:has(a:text('شرایط خرید')) input[type=checkbox]"
        for _ in range(5):
            if page.locator(terms_cb).count():
                break
            nxt = page.get_by_role("button", name=re.compile("^ادامه"))
            if nxt.count() == 0:
                break
            nxt.first.click(); page.wait_for_timeout(1500)
        page.locator(terms_cb).first.check()
        page.get_by_role("button", name=re.compile("ثبت سفارش|پرداخت")).last.click()
        page.wait_for_timeout(5000)
        row = db().execute("SELECT * FROM orders WHERE user_id=(SELECT id FROM users WHERE email_normalized=?) ORDER BY id DESC LIMIT 1", (EMAIL,)).fetchone()
        ok2 = row is not None and row["order_number"] != order_no and row["status"] == "paid"
        step("personal: second order", ok2, {k: row[k] for k in ("order_number", "status", "total_minor")} if row else None)
        if ok2:
            STATE["order2"] = dict(row)
        sp(page, "14b_second_order")
    except Exception as e:
        sp(page, "14b_second_order_fail")
        step("personal: second order", False, repr(e)[:200])
    # 60coin + notifications
    s, r = api("GET", "/me/loyalty", token=tok)
    STATE["loyalty"] = r
    step("relations: 60coin account readable", s == 200, str(r)[:200])
    s, r = api("GET", "/me/notifications", token=tok)
    items = (r or {}).get("items", r if isinstance(r, list) else [])
    step("relations: customer notifications for order", s == 200 and len(items) > 0, f"{s} n={len(items) if isinstance(items, list) else items}")
    visit(page, "/notifications", "personal: notifications page")
    sp(page, "15_notifications")
    visit(page, "/60coin", "personal: 60coin page")
    sp(page, "16_60coin")
    b.close()


def bulk(p):
    b, ctx, page = browser(p, mobile=False)
    login_ui(page, EMAIL, PW)
    visit(page, "/bulk", "bulk: landing")
    sp(page, "20_bulk")
    try:
        occ = page.locator("label:has-text('مناسبت') select").first
        occ.select_option(index=1)
        city = page.locator("label:has-text('شهر تحویل') input").first
        city.fill("تهران")
        page.fill("input[placeholder^='جستجو در کالاها']", "پسته")
        page.get_by_role("button", name="جستجو", exact=True).last.click(); page.wait_for_timeout(2000)
        page.get_by_role("button", name="افزودن", exact=True).first.click(); page.wait_for_timeout(800)
        q = page.locator("label:has-text('تعداد') input").first
        q.fill("20")
        sp(page, "21_bulk_filled")
        page.get_by_role("button", name=re.compile("بررسی قیمت‌ها")).first.click(); page.wait_for_timeout(3000)
        sp(page, "21b_bulk_priced")
        body = page.inner_text("body")
        # 20 × 4,500,000 IRR = 90,000,000 IRR = 9,000,000 تومان (goods only, before VAT/shipping)
        step("bulk: server prices the line from the supplier offer", "۹٬۰۰۰٬۰۰۰" in body, re.findall(r"جمع[^\n]{0,60}", body)[:2])
        page.get_by_role("button", name=re.compile("^ثبت درخواست$")).first.click(); page.wait_for_timeout(3000)
        sp(page, "22_bulk_result")
        tok = page.evaluate("() => localStorage.getItem('60online_token')")
        s, r = api("GET", "/bulk-orders", token=tok)
        n = len((r or {}).get("items", [])) if s == 200 else 0
        step("bulk: request recorded (پیش‌فاکتور/پیگیری)", n > 0, f"{s} n={n} {str(r)[:200]}")
        STATE["bulk"] = r
    except Exception as e:
        sp(page, "22_bulk_fail")
        step("bulk: request recorded (پیش‌فاکتور/پیگیری)", False, repr(e)[:200])
    b.close()


def org(p):
    tok = token_for("e2e-buyer@test.local", PW)
    ORG = S["org_id"]
    # API: org-mode storefront price ≠ retail price
    s, r = api("GET", f"/storefront/products/{P1['slug']}", token=tok, headers={"X-Shopping-Mode": "org"})
    offers = (r or {}).get("offers", [])
    tiers = offers[0]["tiers"].get("organization") if offers else None
    step("org: separate organization price visible to member", bool(tiers) and tiers[0]["unit_price_minor"] == O1["org_price"],
         f"{s} tiers={tiers}")
    s, r = api("GET", f"/storefront/products/{P1['slug']}")
    t = (r.get("offers") or [{}])[0].get("tiers", {})
    step("org: public visitor does NOT see the organization price", not t.get("organization"), str(t)[:120])
    b, ctx, page = browser(p, mobile=False)
    login_ui(page, "e2e-buyer@test.local", PW)
    visit(page, "/org", "org: portal")
    sp(page, "30_org")
    visit(page, f"/products/{P1['slug']}", "org: product page as member")
    sp(page, "31_org_product")
    # organization cart is separate from the personal cart
    s, r = api("POST", "/cart/items", {"product_id": P1["sku_id"], "quantity": 3, "shopping_mode": "org", "organization_id": ORG},
               token=tok, headers={"X-Shopping-Mode": "org", **K()})
    step("org: add to organization cart", s in (200, 201), f"{s} {str(r)[:200]}")
    s, pc = api("GET", "/cart", token=tok, headers={"X-Shopping-Mode": "personal"})
    s2, oc = api("GET", "/cart", token=tok, headers={"X-Shopping-Mode": "org"})
    step("relations: personal cart separate from organization cart", not pc.get("items") and bool(oc.get("items")),
         f"personal={len(pc.get('items', []))} org={len(oc.get('items', []))}")
    line = (oc.get("items") or [{}])[0]
    step("org: org cart line uses organization price", line.get("unit_price_minor") == O1["org_price"], {k: line.get(k) for k in ("unit_price_minor", "quantity", "line_total_minor")})
    visit(page, "/cart", "org: cart page")
    sp(page, "32_org_cart")
    # order via procurement flow (purchase request → approve → org order), the same as journey I
    adm = token_for("e2e-orgadmin@test.local", PW)
    s, r = api("POST", f"/orgs/{ORG}/procurement/requests", {"title": f"خرید آزمون E2E {TS}", "delivery_province": "تهران", "delivery_city": "تهران",
               "delivery_address": "نشانی آزمون E2E", "items": [{"product_id": P1["sku_id"], "free_text_description": P1["name"], "quantity": 3, "unit": "بسته",
               "estimated_unit_price_minor": int(os.environ.get("E2E_PR_ESTIMATE") or O1["org_price"])}]}, token=tok)
    pr = (r or {}).get("purchase_request", r) if s in (200, 201) else None
    step("org: procurement agent creates purchase request", bool(pr and pr.get("id")), f"{s} {str(r)[:200]}")
    if pr:
        api("POST", f"/orgs/{ORG}/purchase-requests/{pr['id']}/submit-with-rules", {}, token=tok)
        if db().execute("SELECT status FROM purchase_requests WHERE id=?", (pr["id"],)).fetchone()[0] != "approved":
            s, r = api("POST", f"/orgs/{ORG}/procurement/requests/{pr['id']}/approve", {"action": "approve"}, token=adm)
            step("org: org admin approves", s == 200, f"{s} {str(r)[:150]}")
        # No organization credit was granted → the org admin sets 50% prepayment (bank transfer confirmed later).
        s, r = api("PUT", f"/orgs/{ORG}/buying-policy", {"payment_method": "prepayment", "prepayment_bps": 5000}, token=adm)
        step("org: org admin sets 50% prepayment (no credit line; 100% is refused by validation)", s == 200, f"{s} {str(r)[:120]}")
        it = db().execute("SELECT id FROM purchase_request_items WHERE purchase_request_id=?", (pr["id"],)).fetchone()[0]
        s, r = api("POST", f"/orgs/{ORG}/orders", {"purchase_request_id": pr["id"], "lines": [{"purchase_request_item_id": it, "offer_id": O1["id"]}],
                   "recipient": {"name": "تدارکات آزمون E2E", "phone": "02112345678"}, "po_reference": f"PO-E2E-{TS}"}, token=adm, headers=K())
        o = (r or {}).get("order") if s == 201 else None
        step("org: organization order created", o is not None, f"{s} {str(r)[:250]}")
        if o:
            STATE["org_order"] = o
            li = db().execute("SELECT unit_price_minor, quantity FROM order_items WHERE order_id=?", (o["id"],)).fetchall()
            step("org: org order priced at organization price (not retail)", all(x["unit_price_minor"] == O1["org_price"] for x in li),
                 [tuple(x) for x in li])
            step("org: org order VAT 10% and total adds up", o["tax_minor"] == o["subtotal_minor"] // 10 and
                 o["total_minor"] == o["subtotal_minor"] + o["shipping_fee_minor"] + o["tax_minor"],
                 {k: o.get(k) for k in ("subtotal_minor", "shipping_fee_minor", "tax_minor", "total_minor", "status")})
            s, r = api("POST", f"/orgs/{ORG}/orders/{o['id']}/confirm-payment", {"reference": f"BANK-E2E-{TS}"}, token=adm)
            step("org: org admin confirms bank payment → paid, sent to supplier", s == 200 and r["order"]["status"] == "paid"
                 and len(r["order"]["fulfillment_orders"]) >= 1, f"{s} {str(r)[:160]}")
            STATE["org_order"] = (r or {}).get("order", o)
            step("relations: ledger balanced after org order", ledger_unbalanced() == 0, "")
            for m in ("personal",):
                s, raw = api("GET", f"/orders?shopping_mode={m}", token=tok, raw=True)
                step("relations: org order not in buyer's personal orders", o["order_number"].encode() not in raw, f"{s}")
    visit(page, "/org", "org: portal after order")
    sp(page, "33_org_after")
    b.close()


def admin(p):
    A = token_for("e2e-admin@test.local", "E2E-Admin!23456")
    b, ctx, page = browser(p, mobile=False)
    set_token(page, A)
    visit(page, "/admin/orders", "admin: orders")
    sp(page, "40_admin_orders")
    body = page.inner_text("body")
    on = STATE.get("order_no")
    step("admin: sees customer order", bool(on) and on in body, on)
    oo = STATE.get("org_order")
    if oo:
        visit(page, "/admin/cases", "admin: org purchases (cases)")
        sp(page, "40b_admin_cases")
        step("admin: sees organization order in «خرید سازمانی و پرونده‌ها»", oo["order_number"] in page.inner_text("body"), oo["order_number"])
        fo = db().execute("SELECT id, status FROM fulfillment_orders WHERE order_id=?", (oo["id"],)).fetchall()
        STATE["org_fo"] = [dict(x) for x in fo]
    # status change: supplier accepts a fulfillment (seller panel) then admin marks delivered
    sup = token_for("e2e-supplier@test.local", PW)
    o2 = STATE.get("order2")
    fo = db().execute("SELECT id, status FROM fulfillment_orders WHERE order_id=? ORDER BY id LIMIT 1", (o2["id"],)).fetchone() if o2 else None
    if fo:
        s, r = api("POST", f"/supplier/orders/{fo['id']}/accept", {}, token=sup)
        step("supplier: accept fulfillment", s == 200, f"{s} {str(r)[:150]}")
        for act in ("prepare", "ready", "dispatch"):
            s, r = api("POST", f"/supplier/orders/{fo['id']}/{act}", {}, token=sup)
            step(f"supplier: {act}", s == 200, f"{s} {str(r)[:120]}")
        s, r = api("POST", f"/admin/fulfillment-orders/{fo['id']}/deliver", {}, token=A)
        step("admin: mark delivered", s == 200, f"{s} {str(r)[:150]}")
        STATE["delivered_fo"] = fo["id"]
    else:
        step("admin: a fulfillment exists to move", False, "no open fulfillment order")
    visit(page, "/admin/reports", "admin: reports")
    sp(page, "41_admin_reports")
    visit(page, "/admin/offers", "admin: offer review")
    sp(page, "42_admin_offers")
    step("admin: offer review lists supplier prices", "پسته اکبری آزمون" in page.inner_text("body"), "")
    visit(page, "/admin/launch", "admin: launch scope")
    sp(page, "43_admin_launch")
    visit(page, "/admin/bulk", "admin: bulk queue")
    sp(page, "44_admin_bulk")
    s, r = api("GET", "/admin/bulk-orders/queue", token=A)
    step("admin: bulk request in queue", s == 200 and len((r or {}).get("items", [])) > 0, f"{s} {str(r)[:150]}")
    b.close()


def relations():
    step("relations: ledger balanced at end", ledger_unbalanced() == 0, "")
    o2 = STATE.get("order2")
    if o2:
        e = db().execute("SELECT entry_type, amount_coins FROM loyalty_ledger_entries WHERE order_id=?", (o2["id"],)).fetchall()
        earn = sum(x["amount_coins"] for x in e if x["entry_type"] == "earn")
        step("relations: 60coin earned on paid order (1 coin per 10,000 IRR net)", earn == o2["subtotal_minor"] // 10000, f"earn={earn} subtotal={o2['subtotal_minor']}")
        n = db().execute("SELECT COUNT(*) FROM user_notifications WHERE link LIKE ?", (f"%{o2['order_number']}%",)).fetchone()[0]
        step("relations: customer notified about the paid order", n > 0, f"notifications for {o2['order_number']}: {n}")
    sup_uid = db().execute("SELECT id FROM users WHERE email_normalized='e2e-supplier@test.local'").fetchone()[0]
    n = db().execute("SELECT COUNT(*) FROM user_notifications WHERE user_id=?", (sup_uid,)).fetchone()[0]
    step("relations: supplier notified about new orders", n > 0, f"supplier notifications={n}")
    oo = STATE.get("org_order")
    if oo:
        ok_ = db().execute("SELECT COUNT(*) FROM user_notifications WHERE link LIKE ?", (f"%{oo['order_number']}%",)).fetchone()[0]
        step("relations: org order notification", ok_ > 0, f"n={ok_}")
    json.dump({k: v for k, v in STATE.items() if k != "cust_token"}, open(f"{E2E_DIR}/journey_k_state.json", "w"), ensure_ascii=False, indent=1, default=str)


with sync_playwright() as p:
    if "personal" in PARTS:
        personal(p)
    if "bulk" in PARTS:
        bulk(p)
    if "org" in PARTS:
        org(p)
    if "admin" in PARTS:
        admin(p)
if "relations" in PARTS:
    relations()
summary("K")
