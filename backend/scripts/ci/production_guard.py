"""CI: a mock payment provider must be refused in production (fail-closed)."""
import os, sys
sys.path.insert(0, ".")
from app.core.config import ConfigError, load_settings
os.environ.update({"APP_ENV": "production",
                   "SECRET_KEY": "f3a9b2c1d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1",
                   "DATABASE_URL": "sqlite:////tmp/ci-guard.db", "PAYMENT_PROVIDER": "mock"})
os.environ.pop("DEMO_MODE", None)
try:
    load_settings()
except ConfigError as e:
    print("OK: mock provider refused in production:", str(e)[:120])
else:
    raise SystemExit("ERROR: production accepted PAYMENT_PROVIDER=mock")
