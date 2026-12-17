"""[TEST ONLY] Explicit registration regression: no API-registration fallback.
Run against isolated loopback E2E services, never production.
"""
import os
import re
import secrets
import sys
import uuid
from urllib.parse import urlparse
from common import BASE, BACKEND, CONSOLE, api, browser, step, summary, sync_playwright

if os.environ.get("APP_ENV") != "test" or any(urlparse(u).hostname not in ("localhost", "127.0.0.1", "::1") for u in (BASE, BACKEND)):
    raise SystemExit("Isolated loopback test environment required")


def register(p, mobile):
    email = f"e2e-register-{uuid.uuid4().hex}@test.local"
    phone = "0912" + f"{secrets.randbelow(10**7):07d}"
    password = "E2E-Pass!23456"
    label = "mobile" if mobile else "desktop"
    b, ctx, page = browser(p, mobile=mobile)
    ctx.route(re.compile(r"^https?://(?!127\.0\.0\.1|localhost)"), lambda r: r.abort())
    before = len(CONSOLE)
    try:
        page.goto(BASE + "/register", wait_until="networkidle")
        page.get_by_placeholder("نام و نام خانوادگی").fill("متقاضی آزمون E2E")
        page.locator("input[type=email]").fill(email)
        page.locator("input[type=tel]").fill(phone)
        for field in page.locator("input[type=password]").all():
            field.fill(password)
        for checkbox in page.locator("input[type=checkbox]").all():
            checkbox.check()
        with page.expect_response(lambda r: r.request.method == "POST" and r.url.endswith("/api/v1/auth/register"), timeout=20000) as response:
            page.locator("form button[type=submit]").last.click()
        status = response.value.status
        page.wait_for_function("() => !!localStorage.getItem('60online_token')", timeout=15000)
        token = page.evaluate("() => localStorage.getItem('60online_token')")
        me_status, me = api("GET", "/auth/me", token=token)
        errors = [msg for _, msg in CONSOLE[before:] if msg.startswith("PAGEERROR")]
        return step(f"register UI {label}", status == 201 and me_status == 200 and me.get("user", {}).get("email") == email and not errors,
                    f"register HTTP {status}, auth/me HTTP {me_status}, pageerrors={len(errors)}")
    except Exception as exc:
        return step(f"register UI {label}", False, str(exc)[:180])
    finally:
        b.close()


with sync_playwright() as p:
    results = [register(p, mobile) for mobile in (True, False)]
summary("register_ui")
sys.exit(0 if all(results) else 1)
