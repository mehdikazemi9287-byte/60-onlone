# Observability Runbook — Phase 8

## Health Probes

### Liveness — `GET /api/v1/health/live`

- Returns 200 `{"status": "alive"}` when the process is running and Flask is responding.
- Does NOT check the database — a DB outage should not cause a container restart.
- Use this as the Docker/Kubernetes liveness probe.

**Docker Compose:**
```yaml
healthcheck:
  test: ["CMD", "curl", "-f", "http://127.0.0.1:8000/api/v1/health/live"]
  interval: 15s
  timeout: 4s
  start_period: 10s
  retries: 5
```

### Readiness — `GET /api/v1/health/ready`

- Returns 200 `{"status": "ready", "schema_version": "XXXX"}` when DB is reachable and migrations are up.
- Returns 503 `{"status": "not_ready", "reason": "..."}` on DB failure.
- Use this to gate traffic — remove from load balancer if 503.

### Combined — `GET /api/v1/health`

- Backward-compatible endpoint combining liveness and readiness.
- Returns: `{"status": "ok", "database": "reachable", "schema_version": "XXXX"}`

## Structured Logging

Logs are emitted as JSON in `staging` and `production` environments:

```json
{
  "timestamp": "2026-08-09T10:30:00.000000+00:00",
  "level": "INFO",
  "logger": "70online",
  "message": "outbox_worker: event 42 (ORDER_CREATED) delivered (attempt 1)",
  "request_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6"
}
```

Log aggregation: ship to ELK, Loki, CloudWatch Logs, or any JSON-capable aggregator.

## Request Correlation

Every request gets an `X-Request-ID` header:
- If the caller provides `X-Request-ID`, the same value is echoed in the response.
- If absent, a UUID is generated and attached.
- The `request_id` appears in all log lines emitted during that request.

Trace a request across logs:
```bash
grep '"request_id": "3fa85f64"' /var/log/70online/app.json | jq .
```

## Outbox Metrics

`GET /api/v1/outbox/metrics` (requires admin token):

```json
{
  "by_status": {"pending": 3, "delivered": 1041, "dead_letter": 1},
  "total": 1045,
  "pending": 3,
  "processing": 0,
  "delivered": 1041,
  "dead_letter": 1,
  "no_subscriber": 0
}
```

**Alert thresholds:**
- `pending > 100`: outbox worker may not be running; check scheduler
- `dead_letter > 0`: events exhausted retries; investigate last_error via `GET /api/v1/integration-events/dead-letter`
- `processing > 0` for more than 10 minutes: stale lease; run `flask outbox-worker-run-once` to recover

## Log Levels

| Level | When |
|---|---|
| DEBUG | Individual query results, routing decisions (development only) |
| INFO | Outbox event delivery, migration runs, worker summaries |
| WARNING | Stale lease recovery, retry scheduling, rate-limit hits |
| ERROR | Dead-letter events, unhandled exceptions |
| CRITICAL | Startup failure, migration failure |

## Load-Test Guidance

### Checkout Concurrency

Verify no double-spending under concurrent load:

```bash
# Spin up 20 concurrent checkout attempts for the same product with stock=1
ab -n 20 -c 20 -p checkout.json -T application/json \
   -H "Authorization: Bearer $TOKEN" \
   http://localhost:8000/api/v1/checkout
# Exactly one should succeed (200), the rest should get 409 or 422
```

### Outbox Throughput

```bash
# Insert 1000 pending events and measure worker throughput
flask outbox-worker-run-once --batch-size 1000
# Measure delivered/s from the summary output
```

## Dashboard Spec (Grafana/similar)

Recommended panels:
1. Request rate (req/s) by status code
2. P50/P95/P99 response latency
3. Checkout success rate (200 vs 4xx/5xx)
4. Outbox pending depth (alert at 100)
5. Outbox dead-letter count (alert at 1)
6. Error rate (5xx/s)
7. DB health (readiness probe success rate)
