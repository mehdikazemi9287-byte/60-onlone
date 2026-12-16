"""[TEST ONLY] e2e-purchase setup: builds a priced storefront through the system's OWN admin + supplier APIs —
the same path the owner must follow on the live site (no SQL inserts of prices/offers).

Isolated temp DB only (E2E_DIR, default /home/claude/qa-e2e). Every name carries «آزمون E2E»; never real data.
Order of steps = what the owner does in the panels:
  admin: /admin/catalog/categories → /admin/catalog/new → /admin/media (+attach) → /admin/catalog-review (publish)
  admin: /admin/suppliers (create, location, link login, onboarding → approved=active)
  supplier: /supplier/offers (create offer with price+stock+confirm; org-channel tier)
  admin: /admin/launch (sale scope: categories + suppliers)
  admin: /admin/organizations (org + members)
Writes ids to $E2E_DIR/setup.json.
"""
import base64, io, json, os, sys, uuid
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import api, token_for, step, summary, E2E_DIR  # noqa: E402

PW = "E2E-Pass!23456"
ADMIN = token_for("e2e-admin@test.local", "E2E-Admin!23456")
assert ADMIN, "admin login failed"
K = lambda: {"Idempotency-Key": "e2e-" + uuid.uuid4().hex}
out = {}


def ok(name, s, r, want=(200, 201)):
    step(name, s in want, f"{s} {str(r)[:220]}")
    if s not in want:
        summary("setup"); sys.exit(1)
    return r


def user(email, name, phone):
    s, r = api("POST", "/auth/register", {"email": email, "password": PW, "full_name": name, "phone": phone})
    if s not in (200, 201):
        step(f"register {email}", s == 409, f"{s} {str(r)[:120]}")
    s, r = api("GET", "/auth/me", token=token_for(email, PW))
    return (r.get("user") or r)["id"]


# 1) taxonomy: products go into the existing category «gift-seasonal» (migration taxonomy) so the occasion pack builder
#    (yalda/nowruz → gift-seasonal, nuts-local) can pick them, exactly like real catalog rows.
CAT = "gift-seasonal"

# 2) products (manual reviewed path, as /admin/catalog/new does) + image + publish
from PIL import Image, ImageDraw  # noqa: E402
products = []
for i, (name, label, color) in enumerate([("پسته اکبری آزمون E2E", "۵۰۰ گرم", (180, 200, 120)),
                                           ("بادام درختی آزمون E2E", "۵۰۰ گرم", (200, 160, 110)),
                                           ("گردو آزمون E2E", "۱ کیلوگرم", (150, 120, 90))]):
    m = ok(f"admin: create product {i+1}", *api("POST", "/admin/catalog/products", {
        "canonical_name_fa": name, "category": CAT, "brand": "برند آزمون E2E", "unit": "بسته",
        "model": label, "description_fa": "کالای ساختگی فقط برای آزمون سربه‌سر.", "tax_category": "STANDARD",
        "vat_applicable": True, "vat_rate_bps": 1000, "manual_review": True, "source_reference": "آزمون E2E محلی",
        "reason": "آزمون E2E", "confirm_real_source": True, "creation_request_key": "e2eprod" + uuid.uuid4().hex[:10],
        "specifications": {"weight_g": 500 if i < 2 else 1000}}, token=ADMIN))
    img = Image.new("RGB", (600, 600), color); ImageDraw.Draw(img).text((200, 290), f"E2E TEST {i+1}", fill=(0, 0, 0))
    buf = io.BytesIO(); img.save(buf, "PNG")
    a = ok(f"admin: upload image {i+1}", *api("POST", "/admin/media", {"data_base64": base64.b64encode(buf.getvalue()).decode(),
         "alt_text": name, "source_reference": "تصویر ساختگی آزمون E2E", "name": f"e2e-{i+1}.png"}, token=ADMIN))["asset"]
    a = ok(f"admin: publish image {i+1}", *api("POST", f"/admin/media/{a['id']}/publish", {"reason": "آزمون E2E", "row_version": a.get("row_version"), "expected_version": a.get("row_version")}, token=ADMIN))["asset"]
    mid = m["id"]
    s, cur = api("GET", f"/admin/catalog/products/{mid}", token=ADMIN)
    rev = (cur.get("product") or cur).get("updated_at") if s == 200 else m.get("updated_at")
    ok(f"admin: attach image {i+1}", *api("POST", f"/admin/media/{a['id']}/attach-to-product", {"master_product_id": mid, "confirm_identity": True,
        "reason": "آزمون E2E", "expected_product_revision": rev, "mode": "primary"}, token=ADMIN))
    v = ok(f"admin: publish product {i+1}", *api("POST", f"/admin/catalog/products/{mid}/visibility", {"visible": True, "reason": "آزمون E2E"}, token=ADMIN))["item"]
    s, d = api("GET", f"/storefront/products/{v['slug']}")
    step(f"storefront detail {i+1} (before price)", s == 200, f"{s} availability={(d or {}).get('availability')} cta={(d or {}).get('cta')}")
    products.append({"master_id": mid, "sku_id": d["product"]["sku_id"], "slug": v.get("slug"), "name": name})
out["products"] = products

# 3) supplier: create → location → login link → onboarding approved (= active)
sup_uid = user("e2e-supplier@test.local", "تأمین‌کننده آزمون E2E", "09120000001")
sup = ok("admin: create supplier", *api("POST", "/admin/suppliers", {"legal_name": "شرکت آزمون E2E", "display_name": "فروشگاه آزمون E2E",
         "national_id": "10101010101", "supplier_type": "retailer", "status": "pending", "notes": "آزمون E2E"}, token=ADMIN))["supplier"]
ok("admin: supplier location", *api("POST", f"/admin/suppliers/{sup['id']}/locations", {"province": "تهران", "city": "تهران",
   "address": "نشانی آزمون E2E", "can_local_delivery": True, "can_intercity_shipping": True}, token=ADMIN))
ok("admin: link supplier login", *api("PATCH", f"/admin/suppliers/{sup['id']}/user", {"user_id": sup_uid}, token=ADMIN))
for st in ("submitted", "under_review", "approved"):
    ok(f"admin: onboarding → {st}", *api("POST", f"/admin/suppliers/{sup['id']}/onboarding/advance", {"to_stage": st, "note": "آزمون E2E"}, token=ADMIN))
s, r = api("GET", f"/admin/suppliers/{sup['id']}", token=ADMIN)
step("supplier active + provenance", s == 200 and r["supplier"]["status"] == "active", {k: r["supplier"].get(k) for k in ("status", "provenance")})
out["supplier_id"] = sup["id"]

# 4) supplier portal: offers with real price + stock + confirm (retail) and an organization-channel tier
SUP = token_for("e2e-supplier@test.local", PW)
prices = [4_500_000, 3_200_000, 2_800_000]  # Rial, net (VAT added at checkout)
offers = []
for p, price in zip(products, prices):
    o = ok(f"supplier: offer {p['name']}", *api("POST", "/supplier/marketplace/offers", {
        "product_id": p["sku_id"], "pricing_mode": "fixed", "channel": "both", "selling_price_minor": price, "stock_quantity": 20,
        "min_order_quantity": 1, "lead_time_days": 2, "source_reference": "آزمون E2E", "confirm": True,
        "tiers": [{"channel": "organization", "min_qty": 1, "unit_price_minor": price * 90 // 100}]}, token=SUP, headers=K()))["offer"]
    offers.append({"id": o["id"], "price": price, "org_price": price * 90 // 100})
out["offers"] = offers

# 4b) organization (admin /admin/organizations) + members: org admin and a procurement agent («مأمور خرید»)
org_admin_uid = user("e2e-orgadmin@test.local", "مدیر سازمان آزمون E2E", "09120000002")
agent_uid = user("e2e-buyer@test.local", "مأمور خرید آزمون E2E", "09120000003")
org = ok("admin: create organization", *api("POST", "/admin/organizations", {"legal_name": "سازمان آزمون E2E", "display_name": "سازمان آزمون E2E",
         "national_id": "14000000001", "billing_email": "e2e-org@test.local"}, token=ADMIN))["organization"]
out["org_id"] = org["id"]
# No admin UI creates/activates an organization (gap, see report): PATCH status → active through the API.
ok("admin: activate organization (API only)", *api("PATCH", f"/organizations/{org['id']}", {"status": "active"}, token=ADMIN))
for em, role in (("e2e-orgadmin@test.local", "organization_admin"), ("e2e-buyer@test.local", "procurement_agent")):
    ok(f"admin: org member {role}", *api("POST", f"/organizations/{org['id']}/members", {"email": em, "role": role}, token=ADMIN))
# organization credit (employer-funded) + allocation per member — API only, no admin page found for it
ok("admin: org credit policy + limit (API only)", *api("PATCH", f"/organizations/{org['id']}", {"credit_policy": "employer_funded", "credit_limit_minor": 500_000_000}, token=ADMIN))
for mid in (1, 2):
    ok(f"admin: credit allocation membership {mid}", *api("POST", f"/organizations/{org['id']}/credit-allocations", {"membership_id": mid, "amount_minor": 200_000_000, "note": "آزمون E2E"}, token=ADMIN, headers=K()))

# 5) storefront before the sale scope (records what the owner sees)
s, r = api("GET", "/storefront/products?availability=purchasable")
out["purchasable_before_scope"] = len((r or {}).get("items", [])) if s == 200 else s
s, r = api("GET", "/admin/launch-policy", token=ADMIN)
out["launch_policy_before"] = r.get("policy") if s == 200 else r
summary("setup")
json.dump(out, open(f"{E2E_DIR}/setup.json", "w"), ensure_ascii=False, indent=1)
print(json.dumps(out, ensure_ascii=False)[:800])
