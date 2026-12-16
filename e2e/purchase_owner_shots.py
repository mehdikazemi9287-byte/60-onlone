"""[TEST ONLY] Screenshots for the owner guide «مالک چطور قیمت واقعی را روشن کند» (docs/reports/e2e-purchase.md).
argv[1] = label suffix (e.g. "on" / "flag_off"). Uses journey K's browser (external hosts blocked)."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import token_for, set_token, shot, E2E_DIR, BASE  # noqa: E402
from common import browser as _browser  # noqa: E402
import re
from playwright.sync_api import sync_playwright

S = json.load(open(f"{E2E_DIR}/setup.json"))
tag = sys.argv[1] if len(sys.argv) > 1 else "on"
with sync_playwright() as p:
    b, ctx, page = _browser(p, mobile=False)
    ctx.route(re.compile(r"^https?://(?!127\.0\.0\.1)"), lambda r: r.abort())
    page.set_default_timeout(60000)
    page.goto(f"{BASE}/products/{S['products'][0]['slug']}", wait_until="load"); page.wait_for_timeout(2500)
    shot(page, f"G_product_{tag}")
    if tag == "on":
        set_token(page, token_for("e2e-supplier@test.local", "E2E-Pass!23456"))
        page.goto(f"{BASE}/supplier/offers", wait_until="load"); page.wait_for_timeout(3000)
        shot(page, "G_supplier_offers")
        set_token(page, token_for("e2e-admin@test.local", "E2E-Admin!23456"))
        for path, name in (("/admin/launch", "G_admin_launch"), ("/admin/suppliers", "G_admin_suppliers"), ("/admin/catalog-review", "G_admin_catalog_review"), ("/admin/offers", "G_admin_offers")):
            page.goto(BASE + path, wait_until="load"); page.wait_for_timeout(2500)
            shot(page, name)
    b.close()
print("ok", tag)
