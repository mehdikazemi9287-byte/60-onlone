"""[TEST ONLY] Stitch customer-scope fidelity screenshots + generic page checks (2026-12-04).

Usage: python3 e2e/stitch_customer_shots.py <out_dir> <role: guest|personal> <route> [<route> ...]
Takes a full-page screenshot of every route at 1440 and 390 px (files <out_dir>/<name>-<role>-<w>.png) and records
status, RTL, horizontal overflow and console errors via common.visit. Needs the isolated backend/frontend of
e2e/env.example.sh; personal = the seeded personal customer demo@60online.ir (test DB only).
"""
import os, re, sys
from playwright.sync_api import sync_playwright
import common as C

out, role, routes = sys.argv[1], sys.argv[2], sys.argv[3:]
os.makedirs(out, exist_ok=True)
token = C.token_for("demo@60online.ir", "Demo!2345") if role == "personal" else None
with sync_playwright() as p:
    for mobile in (False, True):
        b, ctx, page = C.browser(p, mobile=mobile)
        if not mobile:
            page.set_viewport_size({"width": 1440, "height": 900})
        if token:
            C.set_token(page, token)
        for r in routes:
            name = re.sub(r"[^a-z0-9]+", "-", r.strip("/").lower()) or "home"
            C.visit(page, r, f"{role} {r} {'390' if mobile else '1440'}")
            page.wait_for_timeout(1200)
            page.screenshot(path=f"{out}/{name}-{role}-{'390' if mobile else '1440'}.png", full_page=True)
        b.close()
C.summary(f"shots_{role}")
