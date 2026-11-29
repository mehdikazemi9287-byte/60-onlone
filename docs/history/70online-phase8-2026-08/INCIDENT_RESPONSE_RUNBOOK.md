# Incident Response Runbook

## Severity Levels

| Level | Definition | Response Time |
|---|---|---|
| SEV1 | Production down, payments failing, data loss risk | Immediate (< 5 min) |
| SEV2 | Degraded checkout, outbox dead-lettering, elevated errors | < 15 min |
| SEV3 | Performance degradation, single feature broken | < 1 hour |
| SEV4 | Minor bug, non-critical feature affected | Next business day |

---

## Playbook 1 — API Returns 5xx

1. Check liveness: `curl http://localhost:8000/api/v1/health/live`
   - If 200: app is running, error is in a specific handler → check logs
   - If not 200: container is down → `docker compose logs backend --tail=50`

2. Check readiness: `curl http://localhost:8000/api/v1/health/ready`
   - If 503: DB is unreachable → check if volume is mounted, check disk space

3. Find the failing request_id in logs:
   ```bash
   docker compose logs backend | grep '"level": "ERROR"' | tail -20
   ```

4. If startup crash (missing env var):
   ```bash
   docker compose logs backend | grep "ConfigError\|Missing required"
   ```

---

## Playbook 2 — Outbox Dead-Letter Events

1. Check depth: `GET /api/v1/outbox/metrics` (admin token)
2. List dead-letter events: `GET /api/v1/integration-events/dead-letter`
3. Inspect last_error on the worst event: `GET /api/v1/integration-events/<id>`
4. Fix the root cause (connector config, network, external API outage)
5. Replay: `POST /api/v1/integration-events/<id>/replay`
6. Monitor outbox depth returns to 0

---

## Playbook 3 — Checkout Failures

1. Check inventory: verify `quantity_available` > 0 for the product
2. Check fulfillment: if `FulfillmentUnavailableError` in logs, no supplier has sufficient stock
3. Check payment: if PSP is returning errors, check payment provider status page
4. Check credit: if `InsufficientCreditError`, the org credit limit may be reached

---

## Playbook 4 — Database Corruption

1. Stop traffic to the backend immediately
2. Run integrity check:
   ```bash
   sqlite3 /srv/backend/data/70online.db "PRAGMA integrity_check"
   ```
3. If integrity check fails, restore from the latest backup (see `BACKUP_RESTORE_RUNBOOK.md`)
4. After restore, verify readiness probe returns 200

---

## Playbook 5 — SECRET_KEY Compromise

1. Generate a new SECRET_KEY: `openssl rand -hex 32`
2. Update the secret in your environment / secrets manager
3. Restart the backend container — all existing JWTs are immediately invalidated
4. Users will need to log in again
5. Rotate any related secrets (connector config_json credentials) if they were exposed

---

## Post-Incident

- Write a blameless post-mortem within 48 hours
- Document: timeline, root cause, impact, remediation, prevention
- Update runbooks with any gaps discovered during the incident
