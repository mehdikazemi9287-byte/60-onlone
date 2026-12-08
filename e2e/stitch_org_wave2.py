"""[TEST ONLY] Stitch wave 2 (organization / bulk side, 2026-12-08) — screenshots, page checks and access control.

Usage: python3 e2e/stitch_org_wave2.py <out_dir>
Needs the isolated backend/frontend of e2e/env.example.sh (test DB under /tmp only) after scripts.seed,
e2e/fixture_storefront.py and e2e/fixture_stitch_customer.py. Accounts are the seeded demo accounts of the test DB:
guest, personal customer demo@60online.ir, employee alice@parsco.ir, organization admin hr@parsco.ir.
The uploaded sheet is generated here and labelled «[TEST]»; it only creates a case in the throwaway test DB.
Writes <out_dir>/screens/<name>-<role>-<w>.png and <out_dir>/qa-results.json.
"""
import json, os, re, sys
from playwright.sync_api import sync_playwright
import common as C

if not os.path.abspath(C.DB).startswith("/tmp/"):
    sys.exit("refusing: test DB must live under /tmp")
out = sys.argv[1]
shots = os.path.join(out, "screens")
os.makedirs(shots, exist_ok=True)

PUBLIC = ["/business", "/business/register", "/business/guide", "/bulk"]
PANEL = ["/org", "/organization/bulk-upload"]
PRICE = re.compile(r"\d[\d٬,۰-۹]*\s*(تومان|ریال)")


def sheet() -> str:
    import openpyxl
    slugs = [r["slug"] for r in C.db().execute("SELECT slug FROM products WHERE is_active=1 ORDER BY id LIMIT 2")]
    wb = openpyxl.Workbook(); ws = wb.active
    ws.append(["[TEST] فهرست آزمایشی QA — داده‌ی ساختگی"])
    ws.append(["کد کالا", "نام کالا", "تعداد", "واحد", "برند دلخواه"])
    for i, s in enumerate(slugs):
        ws.append([f"{C.BASE}/products/{s}", "", 10 * (i + 1), "عدد", ""])
    ws.append(["", "[TEST] خرمای آزمایشی", 50, "کیلو", "بم"])
    ws.append(["test-missing-code", "[TEST] کالای بی‌کد آزمایشی", 5, "کارتن", ""])
    path = os.path.join(C.E2E_DIR, "test-bulk-sheet.xlsx")
    wb.save(path)
    return path


def checks(page, role, route, w):
    d = page.evaluate("""() => ({h1: document.querySelectorAll('h1').length,
        robots: (document.querySelector('meta[name=robots]')||{}).content||'',
        canonical: (document.querySelector('link[rel=canonical]')||{}).href||'',
        title: document.title, text: (document.querySelector('main')||document.body).innerText,
        logos: [...document.images].filter(i => /logo|brand/i.test(i.src)).map(i => i.src.split('/').pop())})""")
    C.step(f"one h1 {role} {route} {w}", d["h1"] == 1, f"h1={d['h1']}")
    if route in PANEL or route.startswith("/bulk/"):
        C.step(f"noindex {role} {route} {w}", "noindex" in d["robots"], d["robots"])
    else:
        C.step(f"canonical {role} {route} {w}", d["canonical"].endswith(route.split("?")[0]), d["canonical"])
    C.step(f"title {role} {route} {w}", bool(d["title"]) and "شصت" in d["title"], d["title"])
    bad_logo = [l for l in d["logos"] if "60online-app-icon.png" not in l]
    C.step(f"official logo only {role} {route} {w}", not bad_logo, ",".join(bad_logo))
    C.step(f"no «پک» in new pages {role} {route} {w}", "پک" not in d["text"].replace("پک‌ساز", ""), "")
    return d


def run_role(p, role, token, routes):
    for mobile in (False, True):
        w = "390" if mobile else "1440"
        b, ctx, page = C.browser(p, mobile=mobile)
        if not mobile:
            page.set_viewport_size({"width": 1440, "height": 900})
        if token:
            C.set_token(page, token)
        for r in routes:
            C.visit(page, r, f"{role} {r} {w}")
            page.wait_for_timeout(1500)
            d = checks(page, role, r, w)
            if r in PANEL and role != "orgadmin":
                # D-2026-11-29-2 / D-2026-11-30-1: no organization panel or price for anyone but purchasing roles.
                C.step(f"panel closed for {role} {r} {w}", not PRICE.search(d["text"]) and ("ورود" in d["text"] or "نقش خرید سازمانی ندارید" in d["text"]),
                       d["text"][:120].replace("\n", " "))
            name = re.sub(r"[^a-z0-9]+", "-", r.strip("/").lower())
            page.screenshot(path=f"{shots}/{name}-{role}-{w}.png", full_page=True)
        b.close()


def org_flow(p, token, path):
    """Org admin: upload the [TEST] sheet, choose an occasion, price it on the server, then file the case."""
    for mobile in (False, True):
        w = "390" if mobile else "1440"
        b, ctx, page = C.browser(p, mobile=mobile)
        if not mobile:
            page.set_viewport_size({"width": 1440, "height": 900})
        C.set_token(page, token)
        # Harness only: common.browser re-sends writes with route.fetch, which drops a File body from multipart.
        # Let the browser send the upload itself, redirected to the test backend (production: Nginx → Flask).
        ctx.route("**/api/v1/bulk-orders/parse-sheet", lambda rt: rt.continue_(url=rt.request.url.replace(C.BASE, C.BACKEND)))
        C.visit(page, "/organization/bulk-upload", f"orgadmin upload {w}")
        page.wait_for_timeout(1200)
        page.set_input_files("input[type=file]", path)
        page.wait_for_selector("text=ردیف کالا", timeout=15000)
        C.step(f"sheet parsed {w}", page.locator("text=کد در فروشگاه پیدا نشد").count() == 0)
        page.select_option("select:has(option[value=staff])", "staff")
        page.click("text=بررسی قیمت‌ها")
        page.wait_for_selector("text=ثبت پرونده و دریافت پیش‌فاکتور", timeout=15000)
        txt = page.inner_text("body")
        C.step(f"server priced + unknown code became inquiry {w}", "استعلامی" in txt and "کد در فروشگاه پیدا نشد" in txt, "")
        C.step(f"no fake total while inquiry lines exist {w}", "جمع کالاها" not in txt and "پس از استعلام" in txt, "")
        page.screenshot(path=f"{shots}/organization-bulk-upload-orgadmin-priced-{w}.png", full_page=True)
        if not mobile:
            page.click("text=ثبت پرونده و دریافت پیش‌فاکتور")
            page.wait_for_url(re.compile(r"/bulk/BK-"), timeout=15000)
            page.wait_for_timeout(1200)
            C.step("case filed and opened", "/bulk/BK-" in page.url, page.url)
            page.screenshot(path=f"{shots}/bulk-case-orgadmin-{w}.png", full_page=True)
        b.close()


with sync_playwright() as p:
    run_role(p, "guest", None, PUBLIC + PANEL)
    run_role(p, "personal", C.token_for("demo@60online.ir", "Demo!2345"), PANEL + ["/bulk?buyer=group&occasion=nazri"])
    run_role(p, "employee", C.token_for("alice@parsco.ir", "Alice!23456"), PANEL)
    admin = C.token_for("hr@parsco.ir", "Hr!23456789")
    run_role(p, "orgadmin", admin, ["/business"] + PANEL)
    org_flow(p, admin, sheet())

# API-level access check: organization price preview for non-purchasing accounts answers like an unknown org.
org_id = C.db().execute("SELECT id FROM organizations WHERE national_id='10101234567'").fetchone()["id"]
slug = C.db().execute("SELECT slug FROM products WHERE is_active=1 ORDER BY id LIMIT 1").fetchone()["slug"]
body = {"buyer_kind": "organization", "organization_id": org_id, "occasion": "staff", "lines": [{"slug": slug, "quantity": 3}]}
for who, email, pw, want in [("personal", "demo@60online.ir", "Demo!2345", 404), ("employee", "alice@parsco.ir", "Alice!23456", 404),
                             ("orgadmin", "hr@parsco.ir", "Hr!23456789", 200)]:
    s, _ = C.api("POST", "/bulk-orders/preview", body, token=C.token_for(email, pw))
    C.step(f"api org preview {who} -> {want}", s == want, s)
s, _ = C.api("POST", "/bulk-orders/preview", body)
C.step("api org preview guest -> 401", s == 401, s)

ok = sum(1 for r in C.RESULTS if r[1])
with open(os.path.join(out, "qa-results.json"), "w") as f:
    json.dump({"passed": ok, "total": len(C.RESULTS), "results": C.RESULTS, "console": C.CONSOLE}, f, ensure_ascii=False, indent=1)
print(f"== stitch_org_wave2: {ok}/{len(C.RESULTS)} passed")
