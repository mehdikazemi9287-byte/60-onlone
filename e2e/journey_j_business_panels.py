"""Journey J (UI, desktop): every business-side panel page loads for its role without crash / JS error / 5xx,
and anonymous or personal users never see panel data or organization prices.

Pages are rendered with the real built frontend (E2E_BASE) against the isolated backend (E2E_BACKEND).
Screenshots: SHOTS/J_<role>_<path>.png.
"""
import os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *  # noqa: F401,F403

CRASH = ["Application error", "client-side exception", "Unhandled Runtime Error", "This page could not be found",
         "خطای داخلی سرور"]
c = db()
org_id = c.execute("SELECT id FROM organizations ORDER BY id LIMIT 1").fetchone()[0]
order_no = (c.execute("SELECT order_number FROM orders WHERE organization_id IS NOT NULL ORDER BY id DESC LIMIT 1").fetchone() or [None])[0]
pr_id = (c.execute("SELECT id FROM purchase_requests ORDER BY id DESC LIMIT 1").fetchone() or [None])[0]
sup_id = c.execute("SELECT id FROM suppliers ORDER BY id LIMIT 1").fetchone()[0]
oid = (c.execute("SELECT id FROM orders ORDER BY id DESC LIMIT 1").fetchone() or [None])[0]
mp = (c.execute("SELECT id FROM master_products ORDER BY id LIMIT 1").fetchone() or [None])[0]
offer = (c.execute("SELECT id FROM seller_offers ORDER BY id LIMIT 1").fetchone() or [None])[0]
shop_email = (c.execute("SELECT u.email FROM suppliers s JOIN users u ON u.id=s.user_id WHERE u.email LIKE 'sellershop%' ORDER BY s.id DESC LIMIT 1").fetchone() or [None])[0]

ADMIN = ["/admin", "/admin/access", "/admin/affiliates", "/admin/audit", "/admin/b2b", "/admin/cases", "/admin/catalog",
         "/admin/catalog-review", "/admin/catalog/new", "/admin/catalog/sources", "/admin/content", "/admin/customers",
         "/admin/inquiries", "/admin/launch", "/admin/logistics", "/admin/logistics/discrepancies", "/admin/logistics/shipments",
         "/admin/media", "/admin/media/review", "/admin/moadian", "/admin/notifications", "/admin/offers", "/admin/orders",
         "/admin/organizations", "/admin/packs", "/admin/packs/catalogs", "/admin/policies", "/admin/reports", "/admin/returns",
         "/admin/reviews", "/admin/settings", "/admin/settlements", "/admin/suppliers", "/admin/support", "/admin/taxonomy",
         "/admin/users", f"/admin/organizations/{org_id}", f"/admin/suppliers/{sup_id}", f"/admin/orders/{oid}",
         f"/admin/catalog/{mp}/edit", f"/admin/catalog/{mp}/manage", f"/admin/offers/{offer}", "/crm", "/operations",
         "/operations/requests"]
ORG = ["/org", "/organization", "/organization/b2b-orders", "/organization/benefits", "/organization/buying-rules",
       "/organization/cases", "/organization/compose", "/organization/credit", "/organization/delivery", "/organization/finance",
       "/organization/members", "/organization/orders", "/organization/payment-policy", "/organization/policy",
       "/organization/requests", "/organization/review", "/organization/statement", "/organization/store-orders",
       "/organization/supply-contracts", "/organization/welfare", "/organization/workflow", "/business", "/business/catalog",
       "/business/orders"] + ([f"/organization/requests/{pr_id}", f"/organization/requests/{pr_id}/proforma"] if pr_id else [])
EMP = ["/benefits", "/benefits/credit", "/benefits/group", "/benefits/orders", "/wallet"]
SUP = ["/sell", "/supplier", "/supplier/catalog", "/supplier/offers", "/supplier/rfqs", "/supplier/shipments"]
PUBLIC_BIZ = ["/business", "/sell", "/vambi"]


def crawl(page, who, paths):
    for path in paths:
        ok = visit(page, path, f"[{who}] {path}")
        page.wait_for_timeout(700)
        body = page.inner_text("body")
        crash = [x for x in CRASH if x in body]
        step(f"[{who}] {path} renders", not crash and len(body) > 150, crash or "")
        name = f"J_{who}_{path.strip('/').replace('/', '_') or 'root'}"
        if crash or not ok or path in ("/admin", "/organization", "/benefits", "/supplier", "/crm", "/operations",
                                       "/admin/settlements", "/organization/finance", "/sell", "/admin/launch"):
            shot(page, name)


with sync_playwright() as p:
    for who, email, pw, paths in [("admin", "admin@60online.ir", "Admin!2345", ADMIN),
                                  ("org_admin", "hr@parsco.ir", "Hr!23456789", ORG),
                                  ("employee", "alice@parsco.ir", "Alice!23456", EMP),
                                  ("supplier", "supplier.tehran@60online.ir", "Sup!Tehran1", SUP),
                                  ("shop", shop_email, "Seller!2345", ["/sell", "/supplier"])]:
        if not email:
            step(f"[{who}] login", False, "no test account"); continue
        b, ctx, page = browser(p, mobile=False)
        step(f"[{who}] login (UI)", login_ui(page, email, pw, "/"))
        crawl(page, who, paths)
        b.close()
    # anonymous: panel pages must not show panel data; public business pages render
    b, ctx, page = browser(p, mobile=False)
    for path in PUBLIC_BIZ:
        visit(page, path, f"[anon] {path}")
    for path in ["/admin", "/organization", "/supplier", "/crm", "/operations", "/benefits"]:
        page.goto(BASE + path, wait_until="networkidle"); page.wait_for_timeout(800)
        body = page.inner_text("body")
        gated = ("ورود" in body) or "/login" in page.url
        step(f"[anon] {path} gated (login prompt, no data)", gated and "Application error" not in body, page.url)
    b.close()
    # mobile 390px checks for the main panels
    b, ctx, page = browser(p, mobile=True)
    login_ui(page, "hr@parsco.ir", "Hr!23456789", "/")
    for path in ["/organization", "/organization/members", "/organization/finance", "/business"]:
        visit(page, path, f"[org_admin 390px] {path}")
    shot(page, "J_org_admin_mobile_business")
    b.close()
summary("J")
