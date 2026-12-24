# Backup and Restore Runbook

## SQLite Backup

### Online Backup (preferred — no downtime)

SQLite provides a native online backup API that copies the database without locks:

```bash
# Run inside the backend container
sqlite3 /srv/backend/data/70online.db ".backup '/srv/backend/data/backup_$(date +%Y%m%d_%H%M%S).db'"
```

Or from outside the container:

```bash
docker compose exec backend \
  sqlite3 /srv/backend/data/70online.db \
  ".backup '/srv/backend/data/backup_$(date +%Y%m%d_%H%M%S).db'"
```

### Scheduled Backup

Add to host crontab:

```cron
# Daily backup at 02:00 UTC, retain 30 days
0 2 * * * docker compose -f /opt/70online/docker-compose.production.yml exec -T backend \
  sqlite3 /srv/backend/data/70online.db \
  ".backup '/srv/backend/data/backup_$(date +\%Y\%m\%d).db'" && \
  find /srv/backend/data/ -name "backup_*.db" -mtime +30 -delete
```

### Copy Backup Off-Host

```bash
docker compose exec backend cat /srv/backend/data/backup_20260809.db > /mnt/backups/70online_20260809.db
# Or copy the named volume to object storage (S3, Backblaze B2, etc.)
```

## Restore Procedure

### From Backup File (SQLite)

1. **Stop the backend** to prevent writes during restore:
   ```bash
   docker compose -f docker-compose.production.yml stop backend
   ```

2. **Replace the database file:**
   ```bash
   docker compose -f docker-compose.production.yml run --rm backend \
     sh -c "cp /srv/backend/data/backup_YYYYMMDD.db /srv/backend/data/70online.db"
   ```

3. **Verify integrity:**
   ```bash
   docker compose -f docker-compose.production.yml run --rm backend \
     sqlite3 /srv/backend/data/70online.db "PRAGMA integrity_check; PRAGMA foreign_key_check;"
   ```

4. **Restart the backend:**
   ```bash
   docker compose -f docker-compose.production.yml start backend
   ```

5. **Verify readiness:**
   ```bash
   curl http://localhost:8000/api/v1/health/ready
   ```

## Backup Verification

Monthly drill — verify the backup is restorable:

```bash
# In a throwaway container
sqlite3 /path/to/backup.db "PRAGMA integrity_check"
# Expected: ok

sqlite3 /path/to/backup.db "SELECT COUNT(*) FROM users; SELECT COUNT(*) FROM orders;"
# Should show non-zero counts
```

## Point-in-Time Recovery

SQLite does not support WAL-based point-in-time recovery out of the box. Options:

1. **Litestream** — streams SQLite WAL to S3/GCS for near-continuous backup and point-in-time restore.
2. **Frequent scheduled backups** — backup every 15 minutes and accept that data loss window.
3. **Migrate to PostgreSQL** — WAL archiving + pg_basebackup + PITR (see `DATABASE_PRODUCTION_READINESS.md`).

## Retention Policy

| Backup Type | Retention |
|---|---|
| Hourly | 48 hours |
| Daily | 30 days |
| Weekly | 12 weeks |
| Monthly | 12 months |
