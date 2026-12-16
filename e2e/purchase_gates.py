"""[TEST ONLY] Which switch hides prices? Reads the storefront count of purchasable SKUs under the current
backend env, then (optional args) under the admin launch scope and after the 24-hour confirmation window.

  python3 e2e/purchase_gates.py count            → prints purchasable count + one product's sale_blocker
  python3 e2e/purchase_gates.py scope on|off     → admin PUT /admin/launch-policy (category e2e-nuts + E2E supplier)
  python3 e2e/purchase_gates.py age  <hours>     → [TEMP DB ONLY] simulates time passing on the E2E offers' confirmation stamps
  python3 e2e/purchase_gates.py reconfirm        → supplier presses «تأیید قیمت و موجودی» on every own offer
"""
import json, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import api, token_for, db, E2E_DIR  # noqa: E402

S = json.load(open(f"{E2E_DIR}/setup.json"))
cmd = sys.argv[1]
if cmd == "count":
    s, r = api("GET", "/storefront/products?availability=purchasable")
    s2, d = api("GET", f"/storefront/products/{S['products'][0]['slug']}")
    print(json.dumps({"purchasable": len(r.get("items", [])) if s == 200 else s, "availability": d.get("availability"),
                      "sale_blocker": d.get("sale_blocker"), "sales_enabled": d.get("sales_enabled"), "price_minor": d.get("price_minor"),
                      "price_incl_vat_minor": d.get("price_incl_vat_minor"), "list_price_minor": d.get("list_price_minor")}, ensure_ascii=False))
elif cmd == "scope":
    A = token_for("e2e-admin@test.local", "E2E-Admin!23456")
    s, cur = api("GET", "/admin/launch-policy", token=A)
    on = sys.argv[2] == "on"
    pol = {"enabled": on, "category_slugs": ["gift-seasonal"] if on else [], "supplier_ids": [S["supplier_id"]] if on else []}
    if len(sys.argv) > 3 and sys.argv[3] == "nosupplier":
        pol["supplier_ids"] = []
    s, r = api("PUT", "/admin/launch-policy", {"policy": pol, "expected_version": cur["row_version"], "confirmed": True}, token=A)
    print(s, str(r)[:200])
elif cmd == "age":
    h = int(sys.argv[2])
    c = db()
    c.execute(f"UPDATE seller_offers SET last_price_confirmed_at=datetime('now','-{h} hours'), last_inventory_confirmed_at=datetime('now','-{h} hours') WHERE source_reference='آزمون E2E'")
    c.commit(); print("aged", h)
elif cmd == "reconfirm":
    T = token_for("e2e-supplier@test.local", "E2E-Pass!23456")
    for o in S["offers"]:
        s, r = api("POST", f"/supplier/marketplace/offers/{o['id']}/confirm", {}, token=T)
        print(o["id"], s)
