# Database Production Readiness — PostgreSQL Migration Path

## Current State

The application uses SQLite 3 via the stdlib `sqlite3` module. This is appropriate for:
- Single-node deployments
- Development and testing
- Low-to-medium write throughput (< ~100 concurrent writes/second)

For horizontal scaling, read replicas, or managed cloud databases, PostgreSQL is the target.

## SQLite-Specific Patterns That Require Adaptation

### 1. BEGIN IMMEDIATE Transactions

The checkout, inventory reservation, and outbox claim all use `BEGIN IMMEDIATE` for writer serialisation.

**SQLite:** `BEGIN IMMEDIATE` — exclusive write lock for the transaction.

**PostgreSQL equivalent:** `BEGIN; SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;` or use `SELECT ... FOR UPDATE` on the rows being mutated. The `BEGIN IMMEDIATE` wrapper in `app/core/db.py` must be replaced with a PostgreSQL-compatible transaction factory.

### 2. PRAGMA foreign_keys = ON

SQLite requires `PRAGMA foreign_keys = ON` per connection (not persistent). PostgreSQL enforces FK constraints by default.

### 3. strftime() Date Functions

SQLite: `strftime('%Y-%m-%d', created_at)`
PostgreSQL: `TO_CHAR(created_at, 'YYYY-MM-DD')` or `DATE_TRUNC('day', created_at)`

### 4. Partial Indexes

Migration 0021 uses: `CREATE UNIQUE INDEX ... WHERE idempotency_key IS NOT NULL`

PostgreSQL supports partial indexes identically. No change required.

### 5. AUTOINCREMENT vs SERIAL

SQLite: `INTEGER PRIMARY KEY` (implicit autoincrement)
PostgreSQL: `BIGSERIAL PRIMARY KEY` or `GENERATED ALWAYS AS IDENTITY`

All migration files use `INTEGER PRIMARY KEY` — these need to be changed to `BIGSERIAL` for PostgreSQL.

### 6. JSON Storage

SQLite: `TEXT` columns + JSON1 extension (`json_extract()`)
PostgreSQL: `JSONB` column type + `->` / `->>` operators

Affected columns: `payload_json`, `config_json`, `step_data_json`, `fulfillment_plan_json`.

### 7. datetime Storage

The codebase stores datetimes as ISO 8601 text strings. PostgreSQL accepts these as `TIMESTAMPTZ` which provides proper indexing and comparison. Migrating column types from `TEXT` to `TIMESTAMPTZ` improves query performance but requires a data migration.

### 8. CHECK Constraints

SQLite CHECK constraints are parsed but historically not enforced (enforced since SQLite 3.25). PostgreSQL enforces CHECK constraints strictly.

Migration 0021 extends the `connector_accounts.connector_type` CHECK — this will work on PostgreSQL as-is.

## Migration Path

1. Port `app/core/db.py` to use `psycopg2` or `asyncpg`
2. Create a PostgreSQL-flavoured migration set (parallel to current SQLite migrations)
3. Change `BEGIN IMMEDIATE` to `BEGIN; SET TRANSACTION ISOLATION LEVEL SERIALIZABLE`
4. Replace `INTEGER PRIMARY KEY` with `BIGSERIAL PRIMARY KEY`
5. Change `TEXT` JSON columns to `JSONB`
6. Replace `strftime()` calls with PostgreSQL date functions
7. Run full test suite against PostgreSQL test database

## Backup Strategy

See `BACKUP_RESTORE_RUNBOOK.md`.

## Current Concurrency Guarantees

Under SQLite with `BEGIN IMMEDIATE`:
- Product inventory: conditional UPDATE, race-safe
- Supplier stock: conditional UPDATE, race-safe
- Credit: balance re-derived inside serialised transaction
- Outbox claim: atomic under BEGIN IMMEDIATE

These guarantees are preserved under PostgreSQL SERIALIZABLE isolation.
