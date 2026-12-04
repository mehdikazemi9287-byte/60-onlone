"""[TEST ONLY] Extra storefront fixtures for the Stitch customer-scope fidelity pass (2026-12-04).

Run AFTER seed.py + fixture_storefront.py, on an isolated /tmp DB only (refuses any path outside /tmp).
Everything it writes is visibly labeled «[TEST]» / «داده ساختگی» so it can never pass as business data:
  * a synthetic «TEST» SVG photo for every seeded master product (so the homepage photo gate has images);
  * one published [TEST] pack built from seeded products;
  * one seeded supplier exposed as an approved [TEST] booth (shop page /shops/test-booth).
"""
import base64, json, os, sqlite3, sys

DB = os.environ.get("E2E_DB", os.environ.get("E2E_DIR", "/tmp/e2e") + "/e2e.db")
if not os.path.abspath(DB).startswith("/tmp/"):
    sys.exit("refusing: fixture DB must live under /tmp")
c = sqlite3.connect(DB); c.row_factory = sqlite3.Row
COLORS = ["#034EA2", "#E9B949", "#1F7A4D", "#B3261E", "#6B4FBB", "#0A2735", "#C2410C"]


def svg(i: int, label: str) -> str:
    col = COLORS[i % len(COLORS)]
    s = (f'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">'
         f'<rect width="400" height="400" fill="#ffffff"/><rect x="110" y="70" width="180" height="240" rx="18" fill="{col}"/>'
         f'<text x="200" y="200" font-family="sans-serif" font-size="34" font-weight="700" fill="#fff" text-anchor="middle">TEST</text>'
         f'<text x="200" y="355" font-family="sans-serif" font-size="18" fill="#6b7280" text-anchor="middle">QA fixture #{i}</text></svg>')
    return "data:image/svg+xml;base64," + base64.b64encode(s.encode()).decode()


masters = c.execute("SELECT id FROM master_products ORDER BY id").fetchall()
for i, m in enumerate(masters):
    c.execute("UPDATE master_products SET image_urls_json=? WHERE id=?", (json.dumps([svg(i, "")]), m["id"]))

if not c.execute("SELECT 1 FROM packs WHERE slug='test-pack-qa'").fetchone():
    pid = c.execute("""INSERT INTO packs (slug, title_fa, kind, tier, audience, purpose_fa, min_order_qty, status, provenance)
                       VALUES ('test-pack-qa', '[TEST] پک آزمایشی QA (داده ساختگی)', 'livelihood', 'standard', 'household',
                               'فقط برای آزمون محلی — داده‌ی ساختگی', 1, 'published', 'test')""").lastrowid
    for n, m in enumerate(masters[:5]):
        c.execute("INSERT INTO pack_items (pack_id, master_product_id, quantity, required, sort_order) VALUES (?,?,?,?,?)",
                  (pid, m["id"], 1, 1, n))

s = c.execute("SELECT id FROM suppliers ORDER BY id LIMIT 1").fetchone()
if s:
    c.execute("""UPDATE suppliers SET shop_slug='test-booth', shop_title='[TEST] غرفه‌ی آزمایشی (داده ساختگی)',
                 shop_bio='غرفه‌ی ساختگی فقط برای آزمون محلی', shop_city='تهران', shop_province='تهران',
                 onboarding_stage='approved', status='active', seller_kind=COALESCE(seller_kind,'shop') WHERE id=?""", (s["id"],))
c.commit()
print("images", len(masters), "pack test-pack-qa", "booth test-booth")

# A real-flow order for the seeded personal customer (via the public API, mock payment in test mode) so the orders,
# tracking, returns and review screens have something to show. Needs the backend running (E2E_BACKEND).
if os.environ.get("E2E_BACKEND"):
    sys.path.insert(0, os.path.dirname(__file__))
    import uuid
    from common import api, token_for
    tok = token_for("demo@60online.ir", "Demo!2345")
    if tok and not (api("GET", "/orders", token=tok)[1] or {}).get("orders"):
        pid = c.execute("SELECT id FROM products WHERE is_active=1 ORDER BY id LIMIT 1").fetchone()["id"]
        api("DELETE", "/cart", token=tok)
        api("POST", "/cart/items", {"product_id": pid, "quantity": 1}, token=tok)
        terms_v = next((d["version"] for d in api("GET", "/legal/terms")[1].get("documents", []) if d["doc_key"] == "buyer_terms"), None)
        addr = {"recipient_name": "[TEST] گیرنده آزمون", "recipient_phone": "09120000000", "province": "تهران", "city": "تهران",
                "line1": "[TEST] نشانی آزمون", "postal_code": "1234567890"}
        s, r = api("POST", "/checkout", {"shipping_address": addr, "accepted_terms_version": terms_v}, token=tok,
                   headers={"Idempotency-Key": uuid.uuid4().hex})
        print("order", s, (r or {}).get("order", {}).get("order_number") if isinstance(r, dict) else r)
