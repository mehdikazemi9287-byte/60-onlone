"""[TEST ONLY] Personal-wallet fixtures for screenshots (2026-12-08, D-2026-12-08-2).

Runs against the isolated backend of e2e/env.example.sh (APP_ENV=test, mock gateway, DB under /tmp).
Refuses any database path outside /tmp. Everything it creates is labeled «[TEST]» / synthetic:
  * a mock top-up for the seeded personal test customer (mock captures exist only with APP_ENV=test),
  * one synthetic bank account «[TEST] بانک آزمایشی» with a computed test Sheba (not a real account),
  * one «[TEST]» saved address, and one product in the cart so the checkout shows the wallet option.
"""
import os, sys, uuid

sys.path.insert(0, os.path.dirname(__file__))
from common import api, token_for  # noqa: E402

DB = os.environ.get("E2E_DB", os.environ.get("E2E_DIR", "/tmp/e2e") + "/e2e.db")
if not os.path.abspath(DB).startswith("/tmp/"):
    sys.exit("refusing: fixture DB must live under /tmp")


def test_sheba(bban22: str) -> str:
    numeric = "".join(str(int(c, 36)) for c in bban22 + "IR00")
    return f"IR{98 - int(numeric) % 97:02d}{bban22}"


tok = token_for("demo@60online.ir", "Demo!2345")
assert tok, "seeded test customer missing"
st, body = api("POST", "/me/wallet/topups", {"amount_minor": 5_000_000}, token=tok,
               headers={"Idempotency-Key": "fixture-wallet-topup-1"})
print("topup", st, (body or {}).get("topup", {}).get("status"))
if not (api("GET", "/me/bank-accounts", token=tok)[1] or {}).get("items"):
    st, body = api("POST", "/me/bank-accounts", {"bank_name": "[TEST] بانک آزمایشی", "holder_name": "[TEST] کاربر آزمون",
                                                 "card_last4": "0000", "sheba": test_sheba("0" * 10 + "123456789012")},
                   token=tok)
    print("bank account", st)
if not (api("GET", "/me/addresses", token=tok)[1] or {}).get("items"):
    st, _ = api("POST", "/me/addresses", {"title": "[TEST] نشانی آزمون", "recipient": "[TEST] گیرنده آزمون",
                                          "phone": "09120000000", "province": "تهران", "city": "تهران",
                                          "postal_code": "1234567890", "line1": "[TEST] نشانی ساختگی آزمون",
                                          "is_default": True}, token=tok)
    print("address", st)
import sqlite3  # noqa: E402
c = sqlite3.connect(DB)
pid = c.execute("SELECT p.id FROM products p JOIN inventory i ON i.product_id=p.id WHERE p.is_active=1 "
                "AND i.quantity_available > 0 ORDER BY p.id LIMIT 1").fetchone()[0]
api("POST", "/cart/items", {"product_id": pid, "quantity": 1}, token=tok)
print("cart product", pid, "wallet", api("GET", "/me/wallet", token=tok)[1].get("balance_minor"), uuid.uuid4().hex[:4])
