"""Journey L: phone login with a one-time code (new account), mobile and desktop.
[TEST ONLY] isolated temp DB (E2E_DIR); the code is recovered with the test SECRET_KEY, no SMS is sent."""
import re, time
from common import *  # noqa: F401,F403
from playwright.sync_api import sync_playwright
T = str(int(time.time()))[-6:]


def br(p,m):
    b,c,pg=browser(p,m); c.route(re.compile(r"^https?://(?!127\.0\.0\.1)"),lambda r:r.abort()); return b,c,pg
with sync_playwright() as p:
    for m,ph in((True,"0912"+T+"1"),(False,"0912"+T+"2")):
        n="mobile" if m else "desktop"; b,c,pg=br(p,m)
        try:
            pg.goto(BASE+"/login?next=/orders",wait_until="networkidle"); pg.fill("#otp-phone",ph)
            pg.locator("form button[type=submit]").last.click(); pg.wait_for_selector("#otp-code",state="attached")
            pg.wait_for_timeout(800); pg.locator("#otp-code").focus(); pg.keyboard.type(otp_code_from_db(ph))
            pg.locator("form button[type=submit]").last.click(); pg.fill("#otp-name","مشتری آزمون E2E"); pg.locator("form input[type=checkbox]").check()
            pg.locator("form button[type=submit]").last.click()
            pg.wait_for_function("()=>!!localStorage.getItem('60online_token')",timeout=10000); pg.wait_for_timeout(1500)
            step("otp login "+n,True,pg.url)
        except Exception as e: shot(pg,"OTPfail_"+n); step("otp login "+n,False,repr(e)[:200])
        b.close()
summary("L")
