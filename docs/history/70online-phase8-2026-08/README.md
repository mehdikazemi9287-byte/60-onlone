# 70online — Phase 8 Production Hardening

A B2B/B2C/B2E marketplace, built as a **modular monolith**.

> **Read `PHASE8_AUDIT_EVIDENCE.md` before trusting anything in this file.** Every
> claim below maps to a row there with an implementation file, a test file, the
> command that runs it, and the observed result. Nothing is described as
> working unless a test for it was executed and passed.

---

## Most important acceptance principle

> **NO CUSTOMER SHOULD BE SUCCESSFULLY CHARGED FOR AN ORDER THAT 70ONLINE HAS
> NOT SUCCESSFULLY PLANNED AND RESERVED FOR FULFILLMENT.**

This is enforced at the code level: supplier stock is reserved inside `_begin_attempt`
(the same database transaction as inventory reservation and credit reservation),
**before** the PSP is ever called. If any item cannot be routed to a supplier,
`FulfillmentUnavailableError` (422) is raised and the entire transaction rolls back —
no payment intent is created and no money moves.

---

## What works today

**Seven phases are complete.**

**Flow 1 — retail customer (Phase 1):**

```
Register → Login → Browse → Product → Cart → Checkout → Payment → Order → Ledger
```

**Flow 2 — organization + employee credit + split payment (Phase 2):**

```
Organization → Employee → Credit allocation → Quote → Reserve →
Split checkout (credit + card) → Capture → Double-entry ledger → Org reporting
```

**Flow 3 — supplier fulfillment (Phase 3):**

```
Plan fulfillment  ─┐
Reserve stock     ─┤  (inside BEGIN IMMEDIATE, BEFORE PSP)
Reserve credit    ─┘
    │
    ▼
PSP charge (outside any transaction)
    │
    ▼ (success)
Create order → Create FO → Routing audit → Supplier portal
    │
    ▼
Supplier: assigned → accepted → preparing → ready → dispatched → delivered
```

**Flow 4 — ERP / connector integration (Phases 4–6):**

```
Connector wizard → Connector account (MANUAL/MOCK_ERP/CSV_IMPORT/…) →
Outbox fan-out → Adapter dispatch → Inventory sync → Price sync
```

**Flow 5 — procurement / B2B purchasing (Phase 6–7):**

```
Purchase Request → RFQ → Supplier quotes → Award → Purchase Order →
Approve → Complete/Receive (immutable price snapshot throughout)
```

**Flow 6 — tax, accounting & universal gateway (Phase 7):**

```
Tax calculation (org-scoped exemptions) →
Accounting exports → Circuit-breaker gateway → Universal connector routing
```

---

## Architecture

| Layer | Technology |
|---|---|
| Runtime | Python 3.12, Flask 3.1.3 |
| Database | SQLite 3 with stdlib `sqlite3` |
| Auth | scrypt password hash + HS256 JWT |
| Money | Integer minor units throughout — zero floats |
| Ledger | Append-only double-entry |
| Payments | Pluggable adapter (MockPSP in tests) |
| Frontend | Pure ES modules — no build step, no framework |
| Tests | stdlib `unittest` (backend) + `node:test` (frontend) |
| XLSX | openpyxl 3.1.5 |

---

## Phase 8 Production Hardening

**Workstream A — Environment Safety:**
`APP_ENV` (development/test/staging/production), production fails closed on demo `SECRET_KEY` fragments,
`SEED_ON_START` permanently False in production, `.env.example`, `docker-compose.production.yml`.

**Workstream C — Security Hardening:**
Security headers on every response (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
`Referrer-Policy`, `Cache-Control: no-store`, `Permissions-Policy`).
`X-Request-ID` correlation ID echoed. Content-type enforcement (415).
Request-size limits: 1 MB default, 10 MB for import paths.

**Workstream D — Outbox Metrics:**
`GET /api/v1/outbox/metrics` — admin endpoint returning counts by status for dashboard alerting.

**Workstream E — Observability:**
Structured JSON logging (`app/core/logging_config.py`), `g.request_id` per request.
Separate liveness probe `GET /api/v1/health/live` (no DB dependency) and
readiness probe `GET /api/v1/health/ready` (returns 503 on DB failure).

**Workstream F — Datetime Correctness:**
All 32 `datetime.utcnow()` calls replaced with `datetime.now(timezone.utc)` across 17 service files.
Verified by `test_phase8_datetime.py`.

**Workstream I — CI:**
GitHub Actions workflow `.github/workflows/ci.yml`: backend tests, frontend tests, build,
migration clean-room check, `utcnow()` security scan.

**Workstream J — Documentation:**
10 new documents: `PHASE8_PLAN.md`, `PHASE8_AUDIT_EVIDENCE.md`, `PRODUCTION_DEPLOYMENT.md`,
`DATABASE_PRODUCTION_READINESS.md`, `SECURITY_HARDENING.md`, `OBSERVABILITY_RUNBOOK.md`,
`BACKUP_RESTORE_RUNBOOK.md`, `INCIDENT_RESPONSE_RUNBOOK.md`, `REAL_CONNECTOR_CERTIFICATION.md`,
`RELEASE_CHECKLIST.md`.

---

## Phase 7 Security Repairs

Three blockers were repaired in the final Phase 7 pass:

**Blocker 1 — Tax Organization Scope (`backend/app/api/v1/tax.py`):**
`POST /api/v1/tax/calculate` now validates `organization_id` server-side.
Admins must supply a real org; non-admins must have an active `organization_memberships` row.
Cross-tenant access returns 404 (not 403). Absent `organization_id` → no exemption invented.

**Blocker 2 — Real Outbox Fan-out (`backend/app/services/integration_event_service.py`):**
Business events fan out to one independently-retryable `integration_events` row per
eligible ACTIVE connector account, written atomically inside the business transaction.
No connectors → `no_subscriber`. Unknown event type → `dead_letter` (fail-closed).
Each delivery carries a stable idempotency key.

**Blocker 3 — Connector Wizard Finalization (`backend/app/api/v1/connector_wizard.py`):**
`connector_type` is validated against `list_connector_types()` at session creation,
step advance, and completion. `implementation_status` and `connector_account_status`
are derived from the registry — never from request body. Not-implemented connectors
finalize as `status='inactive'`. Raw secrets are stripped from all responses and DB writes.

---

## Fulfillment-First Checkout

### Checkout flow

```
_begin_attempt (single BEGIN IMMEDIATE transaction):
  1. Validate cart and address
  2. Build quote (server-authoritative)
  3. Reserve product inventory           ← conditional UPDATE, race-safe
  4. plan_fulfillment()                  ← routes every cart item; raises
     for each item:                         FulfillmentUnavailableError if any
       engine.route()  →  Candidate[]      item has no valid supplier
  5. reserve_supplier_stock_for_plan()   ← conditional UPDATE per offer,
                                            race-safe under BEGIN IMMEDIATE
  6. create_intent()
  7. Store fulfillment_plan_json in intent
  8. credit_service.reserve()            ← only if credit > 0
  COMMIT
  │
  PSP charge (outside any transaction)
  │
_complete_attempt (BEGIN IMMEDIATE):
  9. create_order / create_order_items
  10. confirm_fulfillment_orders_from_plan()  ← creates FOs from stored plan,
                                                 does NOT re-reserve stock
  COMMIT
```

**If PSP declines:** `_fail_attempt` releases supplier stock,
releases credit, and restores product inventory. The idempotency key stores
the 402 response so a replay returns the same answer.

### Routing engine

| Policy | Behaviour |
|---|---|
| `LOCAL_ONLY` | Only suppliers in the **same city** are eligible. No intercity shipping. |
| `LOCAL_PREFERRED` | Strict tier order: same-city → same-province → intercity. If any same-city supplier is eligible, intercity suppliers are excluded entirely. |
| `NATIONAL_SHIPPING` | All active suppliers with sufficient stock are eligible. |

Scoring (applies within the eligible tier):

```
geo_score    × 30   (same_city=100, same_province=60, intercity=30)
price_score  × 25   (best price in tier = 100)
stock_score  × 15   (proportional to available units)
rating_score × 20   (supplier.rating_x10 / 50 × 100)
prep_score   × 10   (lower prep time = higher score)
```

### Race safety

- Product inventory: `WHERE quantity_available >= qty` conditional UPDATE
- Supplier stock: `WHERE (stock_quantity - stock_reserved) >= quantity` conditional UPDATE
- Credit: balance re-derived inside the serialized transaction
- All three under `BEGIN IMMEDIATE` — one transaction wins, others retry or fail fast

---

## Running the tests

### Backend (1093 unit + integration tests)

```bash
cd backend
pip install -r requirements.txt --break-system-packages
python -m compileall -q app tests
python -m unittest discover -s tests -p "test_*.py"
# Expected: Ran 1093 tests ... OK  (0 failures, 0 errors, 0 skipped)
```

### Frontend (267 unit tests)

```bash
cd frontend
npm ci
node --test tests/*.test.js
# Expected: pass 267, fail 0
```

### Frontend build

```bash
cd frontend
node build.js
# Expected: build succeeded
```

### Migrations (clean-room verification)

```bash
cd backend
python -c "
import tempfile, os, sys
sys.path.insert(0, '.')
from app.core.config import Settings
from app.main import create_app
from app.core.migrator import upgrade, current_version

tmpdir = tempfile.mkdtemp()
settings = Settings(
    secret_key='test-key', database_url=f'sqlite:///{tmpdir}/v.db',
    jwt_algorithm='HS256', access_token_ttl_seconds=3600,
    currency='IRR', currency_exponent=0, payment_provider='mock',
    credit_provider='mock', cors_origins=('http://localhost:3000',),
)
app = create_app(settings=settings)
with app.app_context():
    from app.core.db import _get_db
    db = _get_db()
    print('First run:', upgrade(db))
    with db.read_transaction() as conn:
        fk = conn.execute('PRAGMA foreign_key_check').fetchall()
    print('FK violations:', len(fk))
    print('Head:', current_version(db))
    print('Second run:', upgrade(db))
"
# Expected: migrations 0001–0021, 0 FK violations, head=0021, second run=[]
```

### E2E HTTP smoke test (against a live server)

```bash
# Terminal 1 — start the server
cd backend && python -m flask --app app.main:create_app run --port 8000

# Terminal 2 — run E2E script
bash scripts/e2e_phase3.sh
```

---

## Migration history

| Migration | Purpose |
|---|---|
| 0001 | Initial schema |
| 0002–0003 | Organizations, memberships |
| 0004 | Fulfillment-first checkout |
| 0005–0007 | Supplier portal, logistics |
| 0008–0010 | Connector accounts, integration events |
| 0011–0013 | Inventory sources, price sources, outbox |
| 0014–0017 | Procurement (PR, RFQ, PO) |
| 0018–0020 | Phase 7: accounting, circuit-breaker, gateway |
| 0021 | Extend connector_accounts CHECK; add idempotency_key to integration_events |

---

## Key files changed in Phase 7 three-blocker repair

| File | Change |
|---|---|
| `backend/migrations/0021_extend_connector_types.sql` | Extended CHECK constraint; idempotency_key column + unique index |
| `backend/app/api/v1/tax.py` | Server-side org scope validation |
| `backend/app/services/integration_event_service.py` | `fan_out_business_event()` — per-connector fan-out with idempotency keys |
| `backend/app/services/outbox_worker.py` | Unknown event types fail-closed (raise RuntimeError) |
| `backend/app/services/checkout_service.py` | ORDER_CREATED uses `fan_out_business_event` |
| `backend/app/services/fulfillment_service.py` | FULFILLMENT_CREATED uses `fan_out_business_event` |
| `backend/app/services/inventory_source_service.py` | STOCK_UPDATED uses `fan_out_business_event` |
| `backend/app/services/price_source_service.py` | PRICE_UPDATED uses `fan_out_business_event` |
| `backend/app/api/v1/connector_wizard.py` | Registry-validated connector_type; status derived from registry |
| `backend/requirements.txt` | Added `openpyxl==3.1.5` |
| `backend/tests/test_tax_org_scope.py` | New: 12 Blocker 1 tests |
| `backend/tests/test_outbox_fanout.py` | New: 16 Blocker 2 tests |
| `backend/tests/test_connector_wizard_registry.py` | New: 11 Blocker 3 tests |
| `backend/tests/test_connector_wizard_secret_safety.py` | New: 53 recursive secret-sanitization tests |
| `backend/tests/test_procurement.py` | Fixed: `UPDATE seller_offers ... LIMIT 1` → portable `WHERE id=?` |
