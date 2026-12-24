"""Journey G (API, business side): 500-sweep per role, org lifecycle, organization-price privacy, finance invariants.

[TEST ONLY] Runs against the isolated E2E database (E2E_DB). Every record it creates is labeled "E2E" / "آزمون".
Route list: E2E_DIR/get_routes.txt (parameterless GET routes dumped from app.url_map), optional.
"""
import json, os, re, sys, time, uuid
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *  # noqa: F401,F403

TS = str(int(time.time()))[-6:]
T = {k: token_for(e, p) for k, e, p in [
    ("admin", "admin@60online.ir", "Admin!2345"), ("org_admin", "hr@parsco.ir", "Hr!23456789"),
    ("employee", "alice@parsco.ir", "Alice!23456"), ("personal", "demo@60online.ir", "Demo!2345"),
    ("supplier", "supplier.tehran@60online.ir", "Sup!Tehran1")]}
step("seed logins (admin, org admin, employee, personal, supplier)", all(T.values()), {k: bool(v) for k, v in T.items()})

# ── 1. No 500 on any parameterless GET, for every role ──
routes_file = f"{E2E_DIR}/get_routes.txt"
if os.path.exists(routes_file):
    routes = [r.strip()[len("/api/v1"):] for r in open(routes_file) if r.strip()]
    for who in ("anon", "personal", "employee", "org_admin", "supplier", "admin"):
        bad = []
        for r in routes:
            if "export" in r or "download" in r:
                continue
            s, body = api("GET", r, token=T.get(who), raw=True)
            if s >= 500:
                bad.append(f"{r}={s}")
        step(f"[{who}] no 5xx on {len(routes)} GET routes", not bad, ", ".join(bad)[:300])
else:
    step("route sweep", False, f"missing {routes_file}")

# ── 2. Organization lifecycle: application → admin approval → invite → accept → panel APIs ──
phone = "0912" + TS + "9"[:1]
phone = phone[:11]
s, r = api("POST", "/b2b/applications", {"buyer_kind": "organization", "legal_name": f"سازمان آزمون E2E {TS}",
                                         "contact_name": "رابط آزمون", "phone": phone, "city": "تهران",
                                         "privacy_consent": True})
step("anon submits /business application", s in (200, 201), f"{s} {str(r)[:120]}")
s, r = api("GET", "/admin/b2b/applications", token=T["admin"])
mine = [a for a in (r or {}).get("items", []) if str(TS) in (a.get("legal_name") or "")] if s == 200 else []
step("admin lists the application", bool(mine), f"{s} n={len((r or {}).get('items', [])) if s == 200 else r}")
s, r = api("GET", "/b2b/applications", token=T["personal"])  # must not exist / not leak list to users
step("non-admin cannot list applications", s != 200 or not isinstance(r, dict) or "items" not in r, f"{s}")
s, r = api("GET", "/admin/b2b/applications", token=T["org_admin"])
step("org admin cannot use admin applications API", s in (401, 403), f"{s}")
# new org admin signs up with the invited phone and accepts
email = f"orgadmin{TS}@example.com"
s, r = api("POST", "/auth/register", {"email": email, "password": "OrgAdm!2345", "full_name": "مدیر سازمان آزمون",
                                      "phone": phone, "accept_terms": True, "terms_accepted": True, "privacy_consent": True})
step("invited org admin registers", s in (200, 201), f"{s} {str(r)[:160]}")
tok_new = token_for(email, "OrgAdm!2345")
# [TEST ONLY] OTP codes stay in the dev sender's memory; prove the number directly in the isolated E2E DB.
if tok_new:
    _c = db(); _c.execute("UPDATE users SET phone_verified=? WHERE email_normalized=?", (phone, email)); _c.commit(); _c.close()
org_id = None
if mine:
    from common import BACKEND
    nid = "1" + TS + "0000"
    nid = nid[:10]
    s, r = api("POST", "/admin/b2b/accounts", {
        "application_id": mine[0]["id"], "buyer_kind": "organization", "legal_name": f"سازمان آزمون E2E {TS}",
        "national_id": nid, "credit": {"limit_minor": 0}, "invites": [{"phone": phone, "role": "organization_admin"}]},
        token=T["admin"], headers={"Idempotency-Key": f"e2e-{TS}-{uuid.uuid4().hex[:6]}"})
    step("admin approves application → organization account", s in (200, 201), f"{s} {str(r)[:160]}")
    if s in (200, 201):
        org_id = (r.get("account") or r).get("organization", {}).get("id") if isinstance(r, dict) else None
        org_id = org_id or (r.get("account") or r).get("id") or (r.get("organization_id"))
    s, r = api("GET", "/admin/b2b/applications", token=T["admin"])
    still = [a for a in (r or {}).get("items", []) if a["id"] == mine[0]["id"]] if s == 200 else []
    step("approved application leaves the 'new' queue", not still, f"{s}")
if tok_new:
    s, r = api("GET", "/me/org-invitations", token=tok_new)
    inv = (r or {}).get("items", r.get("invitations", [])) if isinstance(r, dict) else []
    step("invitation visible to invited user", s == 200 and bool(inv), f"{s} {str(r)[:160]}")
    if inv:
        mid = inv[0].get("membership_id") or inv[0].get("id")
        s, r = api("POST", f"/me/org-invitations/{mid}/accept", token=tok_new)
        step("invited user accepts", s == 200, f"{s} {str(r)[:160]}")
    s, r = api("GET", "/me/contexts", token=tok_new)
    ctxs = json.dumps(r, ensure_ascii=False) if s == 200 else ""
    step("org panel context present after accept", s == 200 and bool((r or {}).get("org_panels")), f"{s} {ctxs[:200]}")
    if org_id:
        for path in ["", "/summary", "/members", "/orders", "/credit-allocations", "/credit-transactions"]:
            s, r = api("GET", f"/organizations/{org_id}{path}", token=tok_new)
            step(f"new org admin GET /organizations/<id>{path}", s == 200, f"{s} {str(r)[:100]}")
        s, r = api("POST", f"/organizations/{org_id}/members", {"email": "demo@60online.ir", "role": "employee"}, token=tok_new)
        step("new org admin invites an employee", s in (200, 201), f"{s} {str(r)[:160]}")
        s, r = api("GET", f"/organizations/{org_id}/summary", token=T["employee"])
        step("member of another org is refused", s in (403, 404), f"{s}")

# ── 3. Seeded org (پارس فناوری): panel APIs for admin and employee ──
s, r = api("GET", "/organizations", token=T["org_admin"])
orgs = (r or {}).get("items", r if isinstance(r, list) else []) if s == 200 else []
step("org admin lists own organizations", s == 200 and bool(orgs), f"{s} {str(r)[:120]}")
seed_org = orgs[0]["id"] if orgs else None
if seed_org:
    for path in ["", "/summary", "/members", "/orders", "/credit-allocations", "/credit-transactions"]:
        s, r = api("GET", f"/organizations/{seed_org}{path}", token=T["org_admin"])
        step(f"seed org admin GET /organizations/<id>{path}", s == 200, f"{s} {str(r)[:100]}")
    for path in ["/procurement/dashboard", "/procurement/cases", "/procurement/finance", "/procurement/policy", "/procurement/suppliers"]:
        s, r = api("GET", f"/orgs/{seed_org}{path}", token=T["org_admin"])
        step(f"seed org admin GET /orgs/<id>{path}", s == 200, f"{s} {str(r)[:100]}")
    s, r = api("GET", f"/organizations/{seed_org}/members", token=T["personal"])
    step("personal user refused on org members", s in (401, 403, 404), f"{s}")

# ── 4. Organization prices never visible to anonymous / personal users ──
MARK_WHOLESALE, MARK_RETAIL_T = 7_777_771, 8_888_881
s, r = api("GET", "/supplier/marketplace/offers", token=T["supplier"])
offers = (r or {}).get("items", []) if s == 200 else []
step("supplier lists own offers", s == 200 and bool(offers), f"{s} n={len(offers)}")
target = next((o for o in offers if o.get("channel") == "both" and o.get("product")), None)
slug = None
if target:
    slug = target["product"]["slug"]
    body = {"pricing_mode": "fixed", "channel": "both", "selling_price_minor": target["selling_price_minor"],
            "stock_quantity": max(target.get("stock_quantity") or 0, 50), "min_order_quantity": 1,
            "tiers": [{"channel": "organization", "min_qty": 10, "unit_price_minor": MARK_WHOLESALE}],
            "confirm": True}
    s, r = api("PUT", f"/supplier/marketplace/offers/{target['id']}", body, token=T["supplier"],
               headers={"Idempotency-Key": f"e2e-tier-{TS}"})
    step("supplier sets an organization (wholesale) price tier [test value]", s == 200, f"{s} {str(r)[:160]}")
    pid = target["product_id"]
    q = __import__("urllib.parse").parse.quote(target["product"]["title_fa"][:4])
    surfaces = [f"/storefront/products/{slug}/offers", f"/storefront/products/{slug}", f"/products/{slug}",
                "/storefront/products", "/products", "/catalog/search?q=" + q, "/vambi/search?q=" + q,
                "/feeds/vambi/products", "/storefront/packs", f"/storefront/products/{slug}/offers?quantity=10"]
    def leaks(tok):
        hit, seen = [], []
        for u in surfaces:
            s, raw = api("GET", u, token=tok, raw=True)
            seen.append(f"{u.split('?')[0]}={s}")
            if isinstance(raw, bytes) and str(MARK_WHOLESALE).encode() in raw:
                hit.append(u)
        return hit, seen
    for who in ("anon", "personal"):
        hit, seen = leaks(T.get(who))
        step(f"[{who}] organization tier price NOT exposed", not hit, f"leaked on {hit}; checked {seen}"[:300])
    hit, _ = leaks(T["employee"])
    step("[plain employee] wholesale tier NOT exposed (only purchasing roles)", not hit, f"seen on {hit}")
    hit, _ = leaks(T["org_admin"])
    step("[org purchasing admin] wholesale tier visible on buy box", bool(hit), f"seen on {hit}")
    # Org price must not reach a personal cart either
    s, r = api("POST", "/cart/items", {"product_id": pid, "offer_id": target["id"], "quantity": 10}, token=T["personal"])
    s2, raw = api("GET", "/cart", token=T["personal"], raw=True)
    step("[personal] cart of 10 not priced at organization tier", isinstance(raw, bytes) and str(MARK_WHOLESALE).encode() not in raw,
         f"add={s} cart={s2}")

# ── 5. Finance invariants (DB) ──
c = db()
tables = {r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table'")}
if "ledger_entries" in tables:
    cols = [r[1] for r in c.execute("PRAGMA table_info(ledger_entries)")]
    if "direction" in cols:
        q = """SELECT transaction_id, SUM(CASE WHEN direction='debit' THEN amount_minor ELSE 0 END) d,
                      SUM(CASE WHEN direction='credit' THEN amount_minor ELSE 0 END) k FROM ledger_entries GROUP BY transaction_id HAVING d != k"""
    else:
        dc = "debit_minor" if "debit_minor" in cols else None
        q = f"SELECT transaction_id, SUM({dc}) d, SUM(credit_minor) k FROM ledger_entries GROUP BY transaction_id HAVING d != k" if dc else None
    if q:
        unb = c.execute(q).fetchall()
        n = c.execute("SELECT COUNT(DISTINCT transaction_id) FROM ledger_entries").fetchone()[0]
        step("ledger: every transaction balances (debits = credits)", not unb, f"{n} txns, unbalanced={[tuple(u) for u in unb[:5]]}")
    else:
        step("ledger: balance check", False, f"unknown ledger_entries columns {cols}")
if "commission_rules" in tables:
    rows = [dict(r) for r in c.execute("SELECT * FROM commission_rules")]
    step("commission rules present (expect retail 9% / organization 5%)", bool(rows), str(rows)[:300])
s, r = api("GET", "/admin/ledger/trial-balance", token=T["admin"])
if s == 200:
    tb = json.dumps(r)
    step("admin trial balance endpoint", True, tb[:200])
summary("G")
