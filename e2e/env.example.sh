# Test-only values. Override E2E_DIR / E2E_FRONT_PORT / E2E_BACK_PORT to run several QA runs side by side
# (defaults unchanged: /tmp/e2e, 3000, 8000).
: "${E2E_DIR:=/tmp/e2e}" "${E2E_FRONT_PORT:=3000}" "${E2E_BACK_PORT:=8000}"
mkdir -p "$E2E_DIR"
export E2E_DIR E2E_BASE="http://127.0.0.1:${E2E_FRONT_PORT}" E2E_BACKEND="http://127.0.0.1:${E2E_BACK_PORT}"
export PORT="$E2E_BACK_PORT"
export APP_ENV=test SECRET_KEY=e2e-secret-0123456789abcdef0123456789abcdef DATABASE_URL="sqlite:///${E2E_DIR}/e2e.db" PAYMENT_PROVIDER=mock CREDIT_PROVIDER=mock TEST_SALES_OVERRIDE=1 CORS_ORIGINS="http://127.0.0.1:${E2E_FRONT_PORT}" PUBLIC_BASE_URL="http://127.0.0.1:${E2E_FRONT_PORT}"
export COMMERCE_TEST_MODE=1
# Frontend (next build / next start) — point the server-side proxy and the browser at this backend.
export BACKEND_INTERNAL_URL="http://127.0.0.1:${E2E_BACK_PORT}"
