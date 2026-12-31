"""[TEST ONLY] Round 2026-12-31: items 29 (filters), 02/03 (nothing in stock), 04 (cards open), 12 (request kept
through login), 24 (guest shipments). Needs seed.py + fixture_storefront.py; never a live site."""
import json, os
from urllib.parse import parse_qs, urlparse, unquote
from playwright.sync_api import sync_playwright

BASE = os.environ.get("E2E_BASE", "http://127.0.0.1:3000")
OUT = os.path.join(os.environ.get("E2E_DIR", "/tmp/e2e"), "shots"); os.makedirs(OUT, exist_ok=True)
steps = []


def ok(name, good, note=""):
    steps.append((name, bool(good))); print("PASS" if good else "FAIL", name, note)


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    for w in (360, 390, 768, 1440):
        phone = w < 961
        c = b.new_context(viewport={"width": w, "height": 900}, locale="fa-IR"); p = c.new_page()
        errors = []; p.on("pageerror", lambda e: errors.append(str(e)))
        p.goto(BASE + "/search?sort=bestselling", wait_until="networkidle")
        brand = p.locator("aside input[name=brand]")
        before = brand.count()
        if phone:
            p.get_by_role("button", name="فیلترها", exact=True).click()
        brand.nth(0).check(); p.wait_for_timeout(600)
        if phone:
            ok(f"{w}: phone waits for the button", "brand=" not in p.url)
            p.get_by_role("button", name="اعمال فیلترها").click()
        p.wait_for_url("**brand=**", timeout=15000); p.wait_for_load_state("networkidle")
        ok(f"{w}: brand filter applied", p.locator("article").count() < 14, f"{p.locator('article').count()} cards")
        ok(f"{w}: other brands stay", brand.count() == before, f"{brand.count()}/{before}")
        ok(f"{w}: sort kept", "sort=best_selling" in p.url)
        if not phone:
            brand.nth(1).focus(); p.keyboard.press("Space"); p.wait_for_timeout(2500)
            ok(f"{w}: second brand by keyboard", len(parse_qs(urlparse(p.url).query).get("brand", [])) == 2)
        ok(f"{w}: no sideways scroll", p.evaluate("document.documentElement.scrollWidth<=innerWidth+1"))
        p.screenshot(path=f"{OUT}/filters-{w}.png")
        p.goto(BASE + "/search?availability=purchasable&q=ProBook&brand=none", wait_until="networkidle")
        ok(f"{w}: empty state offers inquiry", p.get_by_text("دیدن کالاهای قابل استعلام").is_visible())
        p.screenshot(path=f"{OUT}/empty-{w}.png")
        ok(f"{w}: no script error", not errors, str(errors)[:200])
        c.close()

    shown = 0
    for _ in range(10):  # the old build lost most of these clicks after the server had answered
        c = b.new_context(viewport={"width": 1440, "height": 900}); p = c.new_page()
        p.goto(BASE + "/search?sort=bestselling", wait_until="networkidle")
        p.locator("nav[aria-label='مرتب‌سازی'] a").nth(3).click(); p.wait_for_timeout(2000)
        shown += "price_asc" in p.url; c.close()
    ok("sort click shows its result every time", shown == 10, f"{shown}/10")

    c = b.new_context(viewport={"width": 1440, "height": 900}, locale="fa-IR"); p = c.new_page()
    p.goto(BASE + "/search?sort=bestselling", wait_until="networkidle")
    links = p.eval_on_selector_all("article h2 a", "a=>a.map(x=>x.getAttribute('href'))")
    bad = [h for h in links if p.request.get(BASE + h).status != 200]
    ok("every listed card opens", links and not bad, f"{len(links)} links, bad={bad}")
    # As nginx does on the server: /api goes straight to Flask (Next's own proxy is read-only on purpose).
    api = os.environ.get("E2E_BACKEND", "http://127.0.0.1:8000")
    c.route("**/api/v1/**", lambda r: r.fulfill(response=r.fetch(url=api + r.request.url[len(BASE):])))
    p.goto(BASE + "/supplier/shipments", wait_until="networkidle")
    ok("guest shipments: login, not loading", p.locator('a[href="/login?next=/supplier/shipments"]').count() == 1
       and not p.get_by_text("در حال بارگذاری…").count())
    # The real path: click the inquiry link on the product page (a hard load hides a lost query).
    p.goto(BASE + "/products/tablet-samsung-tab-a9", wait_until="networkidle")
    plus = p.get_by_role("button", name="افزایش تعداد")
    if plus.count():
        plus.first.click()
    inquiry = p.locator("a[href^='/requests/new?slug=']").first
    want = inquiry.get_attribute("href").split("?", 1)[1]
    inquiry.click(); p.wait_for_url("**/requests/new**"); p.wait_for_timeout(2000)
    soft = p.locator("main a[href*='login?next']").first.get_attribute("href")
    ok("clicked from product page: next keeps the choice", want in unquote(soft), f"{want} | {unquote(soft)}")
    p.goto(BASE + "/requests/new?slug=tablet-samsung-tab-a9&quantity=2", wait_until="networkidle")
    login = p.locator("main a[href*='login?next']").first
    ok("next carries slug and quantity", "slug=tablet-samsung-tab-a9&quantity=2" in unquote(login.get_attribute("href")))
    login.click(); p.wait_for_url("**/login**")
    p.get_by_role("button", name="ورود با رمز عبور ثابت").click()
    form = p.locator("form", has=p.locator("input[type=password]"))
    form.locator("input[type=password]").fill("Alice!23456")
    form.locator("input:not([type=password]):not([type=checkbox])").first.fill("alice@parsco.ir")
    form.locator("button[type=submit]").click()
    p.wait_for_url("**/requests/new**", timeout=20000); p.wait_for_timeout(2500)
    ok("after login: same product", "Tab A9" in p.locator("body").inner_text())
    ok("after login: quantity 2", "2" in p.eval_on_selector_all("input[type=number]", "a=>a.map(x=>x.value)"))
    b.close()
bad = [n for n, g in steps if not g]
json.dump({"passed": len(steps) - len(bad), "total": len(steps), "failed": bad}, open(os.path.join(OUT, "..", "result_m.json"), "w"), ensure_ascii=False)
print(len(steps) - len(bad), "/", len(steps)); raise SystemExit(bool(bad))
