"""Journey B: Gen Z on mobile: sign up, browse shops/brands, PWA install prompt, offline, stores."""
import re, sys, time
sys.path.insert(0, __import__("os").path.dirname(__import__("os").path.abspath(__file__)))
from common import *

email = f"genz{int(time.time())}@example.com"
PW = "GenZ!23456"

with sync_playwright() as p:
    b, ctx, page = browser(p, mobile=True)
    visit(page, "/login", "login")
    # OTP (SMS) login is the default tab. The console SMS sender keeps the code in backend memory, so the test reads the
    # challenge hash from the test DB and recovers the code with the test SECRET_KEY (otp_code_from_db).
    otp_phone = "0935" + str(int(time.time()))[-7:]
    try:
        page.fill("#otp-phone", otp_phone)
        page.get_by_role("button", name="دریافت کد تأیید").click()
        page.wait_for_selector("#otp-code", state="attached", timeout=10000)
        code = otp_code_from_db(otp_phone)
        step("OTP request (code issued)", code is not None, otp_phone)
        page.locator("#otp-code").fill(code)
        page.get_by_role("button", name="ورود به شصت‌آنلاین").click()
        page.wait_for_selector("#otp-name", timeout=10000)  # new phone -> name + terms
        page.fill("#otp-name", "کاربر آزمون پیامکی")
        page.locator("form:has(#otp-name) input[type=checkbox]").check()
        page.get_by_role("button", name="ساخت حساب و ورود").click()
        page.wait_for_function("() => !!localStorage.getItem('60online_token')", timeout=10000)
        step("OTP login creates account + signs in", True, otp_phone)
    except Exception as e:
        err = page.locator("[role=alert]").all_inner_texts()
        step("OTP login creates account + signs in", False, f"{err} {repr(e)[:160]}")
        shot(page, "B_otp_fail")
    page.evaluate("() => localStorage.removeItem('60online_token')")
    visit(page, "/register", "register")
    try:
        page.fill("input[placeholder='نام و نام خانوادگی']", "سارا آزمون")
        page.fill("input[type=tel]", "۰۹۱۲۳۴۵۶۷۸۹")  # Persian digits on purpose
        page.fill("input[type=email]", email)
        pws = page.locator("input[type=password]")
        pws.nth(0).fill(PW); pws.nth(1).fill(PW)
        for cb in page.locator("form input[type=checkbox]").all():
            cb.check()
        page.locator("form button[type=submit]").last.click()
        page.wait_for_function("() => !!localStorage.getItem('60online_token')", timeout=10000)
        step("sign up (Persian-digit mobile)", True, email)
    except Exception as e:
        err = page.locator("[role=alert], .text-danger-600, .text-red-600").all_inner_texts()
        step("sign up (Persian-digit mobile)", False, f"{err} {repr(e)[:120]}")
        shot(page, "B_register_fail")
        login_ui(page, email, PW)
    step("log in after sign up", login_ui(page, email, PW))

    visit(page, "/shops", "shops")
    visit(page, "/brands", "brands")
    # PWA install prompt: fire a synthetic beforeinstallprompt and click the button
    visit(page, "/", "home (pwa)")
    page.evaluate("""() => { const e = new Event('beforeinstallprompt'); e.prompt = () => Promise.resolve();
        e.userChoice = Promise.resolve({outcome: 'dismissed'}); window.dispatchEvent(e); }""")
    page.wait_for_timeout(500)
    btn = page.locator("button", has_text=re.compile("نصب"))
    n_err = len(CONSOLE)
    if btn.count():
        btn.first.click(); page.wait_for_timeout(800)
        step("install-prompt button click no crash", len(CONSOLE) == n_err, CONSOLE[n_err:][:1])
    else:
        step("install-prompt button appears", False, "no button with 'نصب' after synthetic beforeinstallprompt")
    visit(page, "/offline", "offline")
    step("offline page has text", len(page.inner_text("body").strip()) > 20, page.inner_text("main")[:80] if page.locator("main").count() else "")
    visit(page, "/stores", "stores")
    page.fill("input[placeholder='مثلاً تهران']", "تهران")
    page.wait_for_timeout(1500)
    body = page.inner_text("body")
    step("stores city filter", "فروشگاه حضوری" in body or page.locator("li, article").count() > 0,
         "empty-state shown" if "ثبت نشده" in body else "results shown")
    b.close()
summary("B")
