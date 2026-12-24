# Production Deployment Guide

## Prerequisites

- Docker 24+ and Docker Compose v2+
- A reverse proxy (nginx, Caddy, Traefik) terminating TLS in front of ports 8000 and 3000
- A `SECRET_KEY` generated with `openssl rand -hex 32`

## Step-by-Step Deployment

### 1. Generate a Secret Key

```bash
export SECRET_KEY=$(openssl rand -hex 32)
echo "Store this securely: $SECRET_KEY"
```

### 2. Set Required Environment Variables

```bash
export APP_ENV=production
export SECRET_KEY=<generated above>
export DATABASE_URL=sqlite:////srv/backend/data/70online.db
export CORS_ORIGINS=https://yourdomain.com
```

### 3. Start Services

```bash
docker compose -f docker-compose.production.yml up -d
```

### 4. Verify Readiness

```bash
curl http://localhost:8000/api/v1/health/ready
# Expected: {"status": "ready", "schema_version": "0021"}

curl http://localhost:8000/api/v1/health/live
# Expected: {"status": "alive"}
```

### 5. Verify No Demo Seed Ran

The production entrypoint logs `→ production environment — skipping seed`. Verify in container logs:

```bash
docker compose -f docker-compose.production.yml logs backend | grep seed
# Expected: "→ production environment — skipping seed (SEED_ON_START ignored)"
```

## Environment Variables Reference

| Variable | Required | Default | Description |
|---|---|---|---|
| `APP_ENV` | Yes | `development` | One of: development, test, staging, production |
| `SECRET_KEY` | Yes | — | Min 32 chars; no demo fragments in production |
| `DATABASE_URL` | Yes | — | `sqlite:///path/to/file.db` |
| `CORS_ORIGINS` | Yes | `http://localhost:3000` | Comma-separated allowed origins |
| `ACCESS_TOKEN_TTL_SECONDS` | No | `3600` | JWT expiry |
| `PAYMENT_PROVIDER` | No | `mock` | Payment adapter name |
| `CREDIT_PROVIDER` | No | `mock` | Credit adapter name |
| `PORT` | No | `8000` | API server port |
| `SEED_ON_START` | Ignored in prod | — | Ignored when APP_ENV=production |
| `RATE_LIMIT_PER_MINUTE` | No | `0` (disabled) | IP-based rate limit |

## Security Notes

- Never set `APP_ENV=development` in production — the demo-credential guard is bypassed.
- The API binds to `127.0.0.1:8000` in production; expose it only through your reverse proxy.
- Enable TLS termination at the reverse proxy layer.
- Rotate `SECRET_KEY` when a compromise is suspected — all existing JWTs will be invalidated.

## Migrations

Migrations run automatically on container start via `python -m scripts.migrate`. They are idempotent and forward-only. Never delete migration files.

## Outbox Worker

The outbox worker is a CLI one-shot:

```bash
docker compose -f docker-compose.production.yml exec backend \
  flask outbox-worker-run-once --batch-size 50 --lease-timeout-s 300
```

Schedule this via cron or a sidecar container to run every 1–5 minutes.

## Monitoring

- Liveness: `GET /api/v1/health/live` — check every 15s; restart container if it fails
- Readiness: `GET /api/v1/health/ready` — check every 30s; take out of load balancer if it fails
- Outbox depth: `GET /api/v1/outbox/metrics` (admin token required) — alert if `pending` > 100 or `dead_letter` > 0
