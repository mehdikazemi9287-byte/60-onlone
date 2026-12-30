#!/bin/sh
# Migrate, optionally seed, then serve.
# Fails fast if SECRET_KEY is absent.
# SEED_ON_START is ignored in production (APP_ENV=production).
set -e

# Worker container: same image, runs background jobs + monitoring instead of the API.
# Migrations are left to the backend container (one migrator only).
if [ "${1:-}" = "worker" ]; then
  echo "→ starting scheduler"
  exec python -m scripts.scheduler
fi

echo "→ applying migrations"
python -m scripts.migrate

# Production guard: never seed demo data in production.
# In non-production environments SEED_ON_START=1 is the default.
_APP_ENV="${APP_ENV:-development}"
# Sample data (accounts with published passwords) is seeded by default only in development/test.
case "${_APP_ENV}" in development|test) _SEED="${SEED_ON_START:-1}" ;; *) _SEED="${SEED_ON_START:-0}" ;; esac

if [ "${_APP_ENV}" = "production" ]; then
  echo "→ production environment — skipping seed (SEED_ON_START ignored)"
elif [ "${_SEED}" = "1" ]; then
  echo "→ seeding demo data (APP_ENV=${_APP_ENV})"
  python -m scripts.seed
else
  echo "→ skipping seed (SEED_ON_START=${_SEED})"
fi

# Labelled test goods (owner order 2026-12-23): loaded once, never in production. A failure must not stop the site.
python -m scripts.load_test_catalog || echo "→ test catalog not loaded"

# Brands completed one by one, each once (Golestan, Tabiat, Easypick; owner request 2026-12-26). A failure must not stop the site.
python -m scripts.load_brand_completion || echo "→ brand completion not loaded"

# Official brand pictures for goods that have none, once (owner request 2026-12-30). A failure must not stop the site.
python -m scripts.load_official_images || echo "→ official images not loaded"

# Pouya Protein from pooyapro.com, every 6 hours (owner request 2026-12-26). It runs here because the live server has no
# worker container. In the background and time-limited: a failure is recorded and never touches the site.
if [ "${_APP_ENV}" = "production" ] || [ "${_APP_ENV}" = "staging" ]; then
  (sleep 45; while :; do timeout 1800 python -m scripts.sync_pooya_protein || echo "→ pooya sync failed"; sleep 21600; done) &
fi

echo "→ starting API on :${PORT:-8000}"
if [ "${_APP_ENV}" = "production" ] || [ "${_APP_ENV}" = "staging" ]; then
  # One process + threads: the in-memory rate limiter and OTP counters stay exact. Scale threads, not workers,
  # until rate limiting moves to a shared store.
  exec gunicorn app.wsgi:app --bind "0.0.0.0:${PORT:-8000}" --workers 1 --threads "${GUNICORN_THREADS:-8}" \
    --timeout 60 --graceful-timeout 30 --access-logfile - --forwarded-allow-ips "*"
fi
exec python -m app.main
