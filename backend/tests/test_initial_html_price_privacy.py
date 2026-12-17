"""Initial HTML, real Flask fixtures and Next.js. From backend with both dependencies installed:
APP_ENV=test python -m tests.test_initial_html_price_privacy
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

from app.services.consumer_rights_service import gross
from tests import test_org_price_privacy as prices

FRONTEND = Path(__file__).resolve().parents[2] / "frontend"
CATEGORY = "supermarket--oil--liquid"
PACK = "html-privacy-test"


class InitialHtmlPricePrivacyTest(unittest.TestCase):
    def setUp(self):
        # Synthetic rows only, in the existing isolated price-privacy test database.
        t = self.fixture = prices.OrgPricePrivacyTest()
        t.setUp()
        self.addCleanup(t.tearDown)
        with t.db.write_transaction() as conn:
            pid = conn.execute(
                """INSERT INTO packs (slug,title_fa,kind,audience,purpose_fa,status,provenance)
                   VALUES (?, 'سبد آزمون محرمانگی', 'custom', 'household', 'آزمون', 'published', 'real')""",
                (PACK,),
            ).lastrowid
            for i, item in enumerate((t.a, t.b)):
                conn.execute("""INSERT INTO pack_items (pack_id,master_product_id,quantity,required,sort_order)
                                VALUES (?,?,1,1,?)""", (pid, item["master_id"], i))

    def api(self, path, headers):
        response = self.fixture.client.get("/api/v1/" + path, headers=headers)
        self.assertEqual(response.status_code, 200)
        return response.get_json()

    def test_fixture_has_both_price_classes(self):
        t = self.fixture
        product = "storefront/products/" + t.slug_a
        for viewer, expected in ((t.buyer_a, prices.CONTRACT_A), (t.buyer_b, prices.CONTRACT_B_RETAIL)):
            data = self.api(product, viewer)
            required = {prices.WHOLESALE, prices.WHOLESALE_TIER, expected}
            self.assertTrue(t.found(data, required) == required)
        other = self.api("storefront/products/" + t.slug_b, t.buyer_a)
        self.assertTrue(t.found(other, {prices.ORG_ONLY_PRODUCT}))
        self.assertEqual(self.api("auth/me", t.customer)["user"]["role"], "customer")

    def snapshot(self, headers):
        t = self.fixture
        paths = ["storefront/taxonomy", "storefront/packs/" + PACK,
                 "storefront/products?group=family&page=1&page_size=24&sort=relevance&category=" + CATEGORY]
        for slug in (t.slug_a, t.slug_b):
            paths.extend(["storefront/products/" + slug, f"products/{slug}/reviews?page_size=5"])
        return {"/api/v1/" + path: self.api(path, headers) for path in paths}

    @unittest.skipUnless(__name__ == "__main__" or (FRONTEND / "node_modules/next").is_dir(),
                         "Backend-only installation. Install frontend dependencies for the Next.js test.")
    def test_initial_html_price_privacy(self):
        t = self.fixture

        def amounts(*values):
            # Also cover UI rounding from VAT-inclusive rials to whole tomans.
            variants = t.variants(*values)
            return sorted(variants | {(gross(n, t.vat) + 5) // 10 for n in values})

        payload = {
            "product": t.slug_a, "other": t.slug_b, "category": CATEGORY, "pack": PACK,
            "retail": amounts(prices.RETAIL),
            "private": amounts(prices.WHOLESALE, prices.WHOLESALE_TIER, prices.ORG_ONLY_PRODUCT,
                               prices.CONTRACT_A, prices.CONTRACT_B_RETAIL),
            "guest": self.snapshot({}), "customer": self.snapshot(t.customer),
            "authorization": t.customer["Authorization"],
            "control": self.api("storefront/products/" + t.slug_a, t.buyer_a),
        }
        # Keep Next's compiler output and automatic tsconfig adjustments outside the checkout.
        with tempfile.TemporaryDirectory(prefix="initial-html-") as tmp:
            work = Path(tmp)
            for name in ("package.json", "package-lock.json", "tsconfig.json", "next-env.d.ts",
                         "next.config.mjs", "tailwind.config.ts", "postcss.config.mjs"):
                shutil.copyfile(FRONTEND / name, work / name)
            shutil.copytree(FRONTEND / "src", work / "src")
            (work / "node_modules").symlink_to(FRONTEND / "node_modules", target_is_directory=True)
            result = subprocess.run(
                ["node", str(FRONTEND / "tests/render-initial-html.cjs")],
                cwd=work, input=json.dumps(payload), text=True, capture_output=True, timeout=180,
                env={**os.environ, "NODE_ENV": "development", "NEXT_TELEMETRY_DISABLED": "1",
                     "WATCHPACK_POLLING": "30000", "BACKEND_INTERNAL_URL": "http://fixture.invalid"},
            )
        # Never include request headers, HTML, prices or framework diagnostics in public logs.
        self.assertEqual(result.returncode, 0, "Initial HTML verification failed")
        self.assertIn("HTML privacy checks passed", result.stdout)


if __name__ == "__main__":
    unittest.main()
