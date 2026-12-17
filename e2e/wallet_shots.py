"""[TEST ONLY] Personal wallet screenshots + checks (2026-12-08). Run fixture_wallet.py first.

Usage: python3 e2e/wallet_shots.py <out_dir>
/me/addresses and the checkout confirm step (wallet option ticked) at 390 and 1440 px, with the generic
status / RTL / overflow / console checks of common.visit, plus wallet-specific checks.
"""
import os, sys
from playwright.sync_api import sync_playwright
import common as C

out = sys.argv[1]
os.makedirs(out, exist_ok=True)
token = C.token_for("demo@60online.ir", "Demo!2345")
with sync_playwright() as p:
    for mobile in (True, False):
        w = "390" if mobile else "1440"
        b, ctx, page = C.browser(p, mobile=mobile)
        if not mobile:
            page.set_viewport_size({"width": 1440, "height": 900})
        C.set_token(page, token)
        C.visit(page, "/me/addresses", f"/me/addresses {w}")
        page.wait_for_timeout(1500)
        bal = page.locator("[data-testid=wallet-balance]").inner_text()
        C.step(f"wallet balance shown {w}", "۵۰۰٬۰۰۰" in bal or "۵۰۰,۰۰۰" in bal, bal)
        body = page.content()
        C.step(f"no «به‌زودی» wallet/cards {w}", "به‌زودی" not in page.locator("main").inner_text(), "")
        C.step(f"Sheba masked {w}", "123456789012" not in body, "")
        robots = page.locator("meta[name=robots]").first.get_attribute("content") or ""
        C.step(f"noindex {w}", "noindex" in robots, robots)
        page.screenshot(path=f"{out}/me-addresses-wallet-{w}.png", full_page=True)

        C.visit(page, "/checkout", f"/checkout {w}")
        page.wait_for_timeout(1500)
        try:
            page.get_by_role("button", name="ادامه").first.click()
            page.wait_for_timeout(1200)
            page.get_by_role("button", name="ادامه و تأیید").first.click()
            page.wait_for_timeout(1500)
            box = page.locator("[data-testid=use-wallet]")
            C.step(f"checkout wallet option {w}", box.count() == 1, "")
            if box.count():
                box.check()
                page.wait_for_timeout(500)
                txt = page.locator("main").inner_text()
                C.step(f"checkout wallet row {w}", "از کیف پول ۶۰آنلاین" in txt, "")
            d = page.evaluate("() => ({sw: document.documentElement.scrollWidth, iw: innerWidth})")
            C.step(f"checkout confirm no overflow {w}", d["sw"] <= int(w), str(d))
        except Exception as e:  # noqa: BLE001
            C.step(f"checkout flow {w}", False, str(e)[:200])
        page.screenshot(path=f"{out}/checkout-wallet-{w}.png", full_page=True)
        b.close()
C.summary("wallet_shots")
