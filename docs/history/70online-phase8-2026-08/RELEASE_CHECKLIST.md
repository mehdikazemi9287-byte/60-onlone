# Release Checklist

## Pre-Release

- [ ] All tests pass: `cd backend && python -m unittest discover -s tests -p "test_*.py"`
  - Expected: 0 failures, 0 errors, 0 skipped
- [ ] Frontend tests pass: `cd frontend && node --test tests/*.test.js`
  - Expected: pass 267 (or more), fail 0
- [ ] Frontend build succeeds: `cd frontend && node build.js`
- [ ] Migration clean-room check passes (see README.md)
- [ ] No `utcnow()` calls: `grep -r "utcnow()" backend/app/ --include="*.py"` → empty
- [ ] `requirements.txt` pinned to exact versions
- [ ] `PHASE8_AUDIT_EVIDENCE.md` updated with actual test run output

## Security Checks

- [ ] `SECRET_KEY` is cryptographically random (`openssl rand -hex 32`)
- [ ] No secrets in version control: `git log --all --full-history -- "*.env"` → empty
- [ ] No `SEED_ON_START=1` in production compose file
- [ ] `APP_ENV=production` set in production environment
- [ ] CORS origins locked to production domain(s)

## SBOM (Software Bill of Materials)

Generate SBOM before each release:

```bash
pip install cyclonedx-bom --break-system-packages
cd backend
cyclonedx-py requirements -i requirements.txt -o sbom.json --schema-version 1.4
```

Current dependencies:

| Package | Version | License |
|---|---|---|
| Flask | 3.1.3 | BSD-3-Clause |
| PyJWT | 2.12.1 | MIT |
| openpyxl | 3.1.5 | MIT |

Python standard library (sqlite3, hashlib, threading, unittest, etc.) — PSF License.

## Release Versioning

This project uses calendar versioning: `YYYY.MM.N` (e.g., `2026.08.1`).

```bash
git tag -a 2026.08.1 -m "Phase 8 — Production Hardening"
git push origin 2026.08.1
```

## Deployment

1. Pull new image or rebuild: `docker compose -f docker-compose.production.yml build`
2. Apply rolling restart: `docker compose -f docker-compose.production.yml up -d`
3. Verify readiness: `curl http://localhost:8000/api/v1/health/ready`
4. Tail logs for 5 minutes: `docker compose -f docker-compose.production.yml logs -f backend`
5. Check outbox: `GET /api/v1/outbox/metrics` — pending should be near 0

## Rollback

If the release must be rolled back:

```bash
# Roll back to the previous image tag
docker compose -f docker-compose.production.yml stop backend
docker tag 70online-backend:previous 70online-backend:latest
docker compose -f docker-compose.production.yml start backend
```

**Note:** Migrations are forward-only. If the new release added a migration, rolling back will leave the schema at the new version. Verify the old code is compatible with the new schema before rolling back.

## Post-Release

- [ ] Verify `/api/v1/health/ready` returns 200
- [ ] Verify `/api/v1/health/live` returns 200
- [ ] Check error rate in logs for 30 minutes
- [ ] Notify stakeholders
