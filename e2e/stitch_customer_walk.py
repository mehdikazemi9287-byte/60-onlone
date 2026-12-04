"""[TEST ONLY] Customer-scope walkthrough (2026-12-04): every internal link on every scope page answers < 400, plus
a few interactive checks on the Stitch 65 homepage. Isolated env only (e2e/env.example.sh)."""
import sys, urllib.request
from playwright.sync_api import sync_playwright
import common as C
from common import step

GUEST = ["/", "/search", "/category", "/category/laptop", "/login", "/register", "/forgot-password", "/products/laptop-asus-vivobook-15",
         "/cart", "/60club", "/60coin", "/help/faq", "/help/returns", "/terms", "/privacy", "/contact", "/offline",
         "/shops/test-booth", "/yalda", "/brands", "/sell", "/careers", "/assistant"]
PERSONAL = ["/account", "/orders", "/wishlist", "/me/addresses", "/notifications", "/wallet", "/60club", "/60coin", "/cart", "/checkout", "/support"]
checked = {}

def status(path):
    if path not in checked:
        try:
            with urllib.request.urlopen(urllib.request.Request(C.BASE + path, method="GET"), timeout=30) as r:
                checked[path] = r.status
        except urllib.error.HTTPError as e:
            checked[path] = e.code
        except Exception as e:  # noqa: BLE001
            checked[path] = str(e)[:60]
    return checked[path]

def links(page):
    return page.evaluate("""() => [...new Set([...document.querySelectorAll('a[href^="/"]')].map(a => a.getAttribute('href').split('#')[0]).filter(Boolean))]""")

with sync_playwright() as p:
    for role, routes in (("guest", GUEST), ("personal", PERSONAL)):
        b, ctx, page = C.browser(p, mobile=False)
        if role == "personal":
            C.set_token(page, C.token_for("demo@60online.ir", "Demo!2345"))
        for r in routes:
            C.visit(page, r, f"{role} {r}")
            bad = [(h, s) for h in links(page) if not h.startswith("/api/") for s in [status(h)] if not (isinstance(s, int) and s < 400)]
            step(f"{role} {r}: internal links < 400", not bad, bad[:5])
        if role == "guest":
            page.goto(C.BASE + "/", wait_until="networkidle")
            tabs = page.locator("#home-picks ~ * [role=tab], section[aria-labelledby=home-picks] [role=tab]")
            n = tabs.count()
            if n > 1:
                tabs.nth(1).click()
                step("home: selection tab switches panel", page.locator("#picks-panel-1").is_visible() and not page.locator("#picks-panel-0").is_visible())
            page.locator("#today button:has-text('افزودن به سبد')").first.click()
            page.wait_for_url("**/login**", timeout=10000)
            step("home: guest add-to-cart goes to login with next=/", "next=%2F" in page.url or "next=/" in page.url, page.url)
        else:
            page.goto(C.BASE + "/", wait_until="networkidle")
            page.locator("#today button:has-text('افزودن به سبد')").first.click()
            page.wait_for_timeout(1500)
            step("home: personal add-to-cart confirms", page.locator("#today :text('به سبد اضافه شد')").count() > 0)
        b.close()
print("links checked:", len(checked))
C.summary("walk")
