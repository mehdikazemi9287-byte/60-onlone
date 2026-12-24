# Phase 6 Final — Audit Evidence (Blocker Repair + Micro-Repair Edition)

## Implementation Summary

Phase 6 Final adds zero-touch auto-discovery, finance automation, exception
management, and XLSX import to the 60online marketplace backend and frontend.

Phase 6 Final Repair fixes 10 blockers identified by independent code audit,
adding migration 0014, rewriting 5 core services/APIs, and adding 39 new tests.

Phase 6 Micro-Repair (this delivery) applies 6 targeted safety fixes confirmed
by Red Team review, adding migration 0015, patching 4 services, and adding 17 new tests.

---

## Regression Results (Phase 6 Accepted Final — Post Micro-Repair)

| Suite | Tests | Pass | Fail | Skip |
|-------|-------|------|------|------|
| Backend Phase 1–5 | 495 | 495 | 0 | 0 |
| Backend Phase 6 (original) | 146 | 146 | 0 | 0 |
| Backend Phase 6 Repair (new, 0014) | 39 | 39 | 0 | 0 |
| Backend Phase 6 Micro-Repair (new, 0015) | 17 | 17 | 0 | 0 |
| Backend migration 0014 (updated head check) | 1 updated | 1 | 0 | 0 |
| **Backend total** | **738** | **738** | **0** | **0** |
| Frontend JS | 267 | 267 | 0 | 0 |
| Frontend build | — | ✅ OK | — | — |
| Migration 0001→0015 from clean DB | — | ✅ OK | — | — |
| `PRAGMA foreign_key_check` | 0 violations | — | — | — |
| 10K product discovery (run 1) | processed=10000 | ✅ | — | — |
| 10K product discovery (run 2 idempotency) | matched=10000, new=0 | ✅ | — | — |

**Zero required skips. Zero failures.**

---

## Blocker Repair Status

| # | Blocker | Status | Test File |
|---|---------|--------|-----------|
| B1 | `ProductKnowledgeSource` bypassed in resolution pipeline | ✅ FIXED | `test_acceptance_scenario_final.py` |
| B2 | Same GTIN from two suppliers returns same `seller_offer` | ✅ FIXED | `test_acceptance_scenario_final.py` |
| B3 | Auto-discovery writes directly to `seller_offers`, bypassing source model | ✅ FIXED | `test_acceptance_scenario_final.py` |
| B4 | Supplier invoice API trusts `body.supplier_id` (tenant isolation breach) | ✅ FIXED | `test_invoice_security.py` |
| B5 | Three-way match only compared PO total vs invoice total | ✅ FIXED | `test_financial_acceptance.py` |
| B6 | Finance exceptions did not route to Exception Inbox | ✅ FIXED | `test_financial_acceptance.py` |
| B7 | Reconciliation matched by `amount_minor` alone with `LIMIT 1` | ✅ FIXED | `test_reconciliation_v2.py` |
| B8 | `field_provenance` table not populated by enrichment pipeline | ✅ FIXED | `test_acceptance_scenario_final.py` |
| B9 | Certification harness only worked with MockERP, not reusable | ✅ FIXED | `test_certification_harness.py` |
| B10 | Docs claimed VERIFIED for code paths not exercised by tests | ✅ FIXED | (this file + updated docs) |

---

## Files Added or Modified in Repair Pass

### SQL Migration (1 new)

| File | Changes |
|------|---------|
| `backend/migrations/0014_repair_blockers.sql` | Adds `idempotency_key TEXT` to `exceptions`; adds `line_discrepancy_json TEXT NOT NULL DEFAULT '[]'` to `three_way_matches`. Purely additive — no DROP, no ALTER existing columns. |

### Backend Services (5 rewritten or modified)

| File | Blocker | What Changed |
|------|---------|--------------|
| `backend/app/services/product_resolution_service.py` | B1, B2, B3, B8 | Full rewrite: knowledge source pipeline wired; supplier-scoped offer lookup (B2); source model price/inventory writes (B3); field_provenance population (B8) |
| `backend/app/services/exception_service.py` | B6 | Added `idempotency_key` param; check-before-insert deduplication |
| `backend/app/services/invoice_service.py` | B6 | Routes duplicate invoice → Exception Inbox with idempotency key |
| `backend/app/services/three_way_match_service.py` | B5, B6 | Full rewrite: real line-level match (product/qty/price); supplier identity check; routes mismatches to Exception Inbox |
| `backend/app/services/reconciliation_service.py` | B7, B6 | Full rewrite: multi-signal matching (provider_ref → external_reference → amount); ambiguous → Exception Inbox |

### Backend API (1 rewritten)

| File | Blocker | What Changed |
|------|---------|--------------|
| `backend/app/api/v1/invoices.py` | B4 | supplier_id derived from auth token; cross-supplier → 404 (no existence leakage) |

### Backend Adapters (2 modified, 1 new)

| File | Blocker | What Changed |
|------|---------|--------------|
| `backend/app/adapters/connectors/base.py` | B9 | Added `capabilities()` base method |
| `backend/app/adapters/connectors/mock_erp_v2.py` | B9 | Added `capabilities()` with feature flags |
| `backend/app/adapters/connectors/certification_harness.py` | B9 | NEW: reusable `ConnectorCertificationHarness` class with 9 checks |

### Documentation (3 updated)

| File | Blocker | What Changed |
|------|---------|--------------|
| `docs/PRODUCT_KNOWLEDGE_ADAPTER.md` | B1, B3, B8, B10 | Documents actual wired pipeline; source model; field_provenance; removes false VERIFIED claims |
| `docs/CONNECTOR_SDK.md` | B9, B10 | Documents `ConnectorCertificationHarness` API; removes false claims about unimplemented connectors |
| `docs/PHASE6_FINAL_AUDIT_EVIDENCE.md` | B10 | This file — full repair audit trail |

---

## Micro-Repair Status (Phase 6 Accepted Final)

| # | Repair | Status | Evidence |
|---|--------|--------|----------|
| M1 | Remove mock_catalogue fallback from production `_get_active_knowledge_sources` | ✅ FIXED | `test_micro_repairs.Repair1NoMockFallbackTest` (2 tests) |
| M2 | Never fabricate `cost_price_minor` via `int(price * 0.8)` — NULL when unknown | ✅ FIXED | `test_micro_repairs.Repair2CostPriceNullTest` (1 test) |
| M3 | Three-way match validates document existence BEFORE INSERT; nonexistent IDs → MISSING_DOCUMENT; no FK crash | ✅ FIXED | `test_micro_repairs.Repair3MissingDocumentTest` (4 tests) |
| M4 | Financial exception failures logged at ERROR, never `except Exception: pass` | ✅ FIXED | `test_micro_repairs.Repair4ExceptionLoggingTest` (2 tests) |
| M5 | Reconciliation reference match validates `amount_minor` + `currency`; wrong economic data → partial, not MATCHED@10000 | ✅ FIXED | `test_micro_repairs.Repair5ReconciliationEconomicValidationTest` (4 tests) |
| M6 | DB-level partial UNIQUE INDEX on `exceptions.idempotency_key WHERE NOT NULL` (migration 0015) | ✅ FIXED | `test_micro_repairs.Repair6IdempotencyIndexTest` (4 tests) |

### Micro-Repair Files Changed

| File | Repair | What Changed |
|------|--------|--------------|
| `backend/app/services/product_resolution_service.py` | M1, M2 | `_get_active_knowledge_sources` returns `[]` not `["mock_catalogue"]`; `cost_price_minor=None` (never `int(price*0.8)`) |
| `backend/app/services/three_way_match_service.py` | M3, M4 | Pre-INSERT missing-doc detection with `missing_ids` dict; FK-safe NULL values for absent docs; `_create_exception_audited` logs failures at ERROR |
| `backend/app/services/invoice_service.py` | M4 | `except Exception: pass` → `log.error(...)` for duplicate_invoice exception creation |
| `backend/app/services/reconciliation_service.py` | M4, M5 | `_match_one_item` returns 5-tuple; Step 1 validates `amount_minor` AND `currency`; `except Exception: pass` → `log.error(...)` |
| `backend/migrations/0015_idempotency_index.sql` | M6 | `CREATE UNIQUE INDEX IF NOT EXISTS idx_exceptions_idempotency_key ON exceptions(idempotency_key) WHERE idempotency_key IS NOT NULL` |
| `backend/tests/test_micro_repairs.py` | M1–M6 | 17 new tests covering all 6 micro-repairs |
| `backend/tests/test_migration_0014.py` | M6 | Updated `test_schema_head_is_0014` → `test_schema_head_is_0015` (head is now 0015) |

---

## New Test Files (39 tests — Phase 6 Repair Pass)

| File | Tests | What It Verifies |
|------|-------|-----------------|
| `backend/tests/test_migration_0014.py` | 6 | idempotency_key column exists; line_discrepancy_json exists; NULL accepted; idempotency dedup; schema head = 0014; no float columns |
| `backend/tests/test_acceptance_scenario_final.py` | 8 | Full B1/B2/B3/B8 scenario: unknown GTIN → knowledge enrichment → new_canonical; field_provenance; Supplier B same GTIN → new independent offer; source model tables; stale update ignored |
| `backend/tests/test_financial_acceptance.py` | 8 | Mock OCR invoice capture; duplicate → exception; PO+invoice match; qty mismatch when totals match; mismatch exception; PSP ref match; same-amount ambiguous → exception; exception idempotency |
| `backend/tests/test_invoice_security.py` | 4 | Supplier A cannot GET B's invoice (404); Supplier A list doesn't leak B's invoices; Supplier A POST with B's supplier_id → creates under A; admin sees all |
| `backend/tests/test_reconciliation_v2.py` | 4 | Unique ref match at 10000 confidence; two same-amount → ambiguous + exception; single amount → 7000; no match → unmatched |
| `backend/tests/test_certification_harness.py` | 9 | MockErpV2 passes all 9 checks; float price caught; pagination overlap caught; harness reusable with minimal adapter |

---

## Original Phase 6 Files (carried forward)

### SQL Migrations (0011–0013)

| File | Tables Created |
|------|----------------|
| `backend/migrations/0011_product_resolution.sql` | `resolution_attempts`, `field_provenance`, `knowledge_sources`, `import_column_templates` |
| `backend/migrations/0012_exceptions.sql` | `exceptions`, `connector_health_log` |
| `backend/migrations/0013_finance_automation.sql` | `procurement_orders`, `supplier_invoices`, `supplier_invoice_lines`, `three_way_matches`, `reconciliation_batches`, `reconciliation_items` |

All migrations are purely additive. Zero REAL/FLOAT columns — all money in INTEGER Rials, confidence in INTEGER bps.

### Backend Adapters

| File | Description |
|------|-------------|
| `backend/app/adapters/knowledge/base.py` | `ProductKnowledgeSource` ABC |
| `backend/app/adapters/knowledge/mock_catalogue.py` | `MockCatalogueKnowledgeSource` (10K products) |
| `backend/app/adapters/knowledge/registry.py` | Knowledge adapter registry |
| `backend/app/adapters/invoice/base.py` | `InvoiceCaptureAdapter` ABC |
| `backend/app/adapters/invoice/mock_ocr.py` | `MockOcrAdapter` |
| `backend/app/adapters/invoice/registry.py` | Invoice adapter registry |
| `backend/app/adapters/connectors/mock_erp_v2.py` | `MockErpV2Connector` (10K products, generator, outage sim) |

### Backend Services

| File | Description |
|------|-------------|
| `backend/app/services/auto_discovery_service.py` | Zero-touch ERP discovery pipeline |
| `backend/app/services/xlsx_import_service.py` | XLSX parsing with float rejection |
| `backend/app/services/column_recognition_service.py` | Auto column header recognition |

### Backend API Blueprints

| File | Endpoints |
|------|-----------|
| `backend/app/api/v1/exceptions.py` | GET/POST `/api/v1/exceptions`, resolve, assign, bulk-resolve |
| `backend/app/api/v1/reconciliation.py` | CRUD `/api/v1/reconciliation/batches`, run matching |
| `backend/app/api/v1/discovery.py` | POST `/api/v1/discovery/run` |

### Original Backend Tests (Phase 6)

| File | Tests |
|------|-------|
| `backend/tests/test_migration_0011.py` | 6 tests |
| `backend/tests/test_migration_0012.py` | 6 tests |
| `backend/tests/test_migration_0013.py` | 7 tests |
| `backend/tests/test_product_resolution.py` | 11 tests |
| `backend/tests/test_exception_inbox.py` | 12 tests |
| `backend/tests/test_finance_automation.py` | 15 tests |
| `backend/tests/test_large_import.py` | 10K product discovery (end-to-end) |
| `backend/tests/test_connector_certification.py` | 13 tests |
| `backend/tests/test_xlsx_import.py` | 8 tests |
| `backend/tests/test_e2e_scenarios.py` | 20 tests |

### Frontend JS Modules

| File | Exports |
|------|---------|
| `frontend/src/exception-inbox.js` | `exceptionTypeFa`, `exceptionSeverityFa`, `exceptionStatusFa`, `formatExceptionSummary` |
| `frontend/src/finance-automation.js` | `invoiceStatusFa`, `threeWayResultFa`, `reconciliationStatusFa`, `formatInvoiceTotal` |
| `frontend/src/product-resolution.js` | `resolutionResultFa`, `formatResolutionSummary`, `confidencePercent` |

### Frontend Tests

| File | Tests |
|------|-------|
| `frontend/tests/exception-inbox.test.js` | 25 tests |
| `frontend/tests/finance-automation.test.js` | 22 tests |
| `frontend/tests/product-resolution.test.js` | 22 tests |

---

## Critical Invariants Verified

### No REAL/FLOAT money columns

```sql
-- All money columns in migrations 0011-0014:
-- INTEGER — verified by test_migration_0014.py::test_no_float_columns
```

### confidence_bps is INTEGER basis points

```python
# product_resolution_service.py:
confidence_bps = 10000  # INTEGER, not 1.0 or 100.0

# Frontend:
confidencePercent(10000)  # → 100  (bps / 100)
confidencePercent(9000)   # → 90
confidencePercent(0.5)    # → 0   (non-integer → returns 0)
```

### 10K product discovery runs end-to-end

`test_large_import.py::test_10k_product_discovery_end_to_end` processes all
10,000 products from MockErpV2Connector and verifies:
- `result["processed"] == 10000`
- No crashes or memory issues (generator pattern)
- Second run achieves idempotency (matched instead of new_canonical)

### Idempotent sync

Second run of discovery on same connector account matches existing products
rather than creating duplicates.

### Float rejection in XLSX import

```python
# xlsx_import_service.py:
if isinstance(value, float):
    raise ValidationError(f"Float price not allowed: {value}")
```

### Supplier isolation (Blocker 4)

```python
# invoices.py:
# Supplier: supplier_id ALWAYS from auth token, body.supplier_id IGNORED
# Cross-supplier GET → 404 (not 403 — no existence leakage)
```

### Idempotent exception creation (Blocker 6)

```python
# exception_service.py:
# idempotency_key checked before INSERT
# Duplicate keys return existing exception without creating a second row
# Keys: "dup_invoice:{sid}:{number}:{date}", "3wm:mismatch:inv:{id}", "recon:ambig:{batch}:{item}"
```

### Reconciliation multi-signal matching (Blocker 7)

Priority:
1. `external_ref` == `payments.provider_ref` → confidence 10000 (MATCHED)
2. `external_ref` == `settlement_batches.external_reference` → confidence 9500 (MATCHED)
3. Single payment with same `amount_minor` → confidence 7000 (MATCHED)
4. Multiple same-amount candidates → `partial` status → Exception Inbox (NOT auto-matched)

### Three-way match is truly line-level (Blocker 5)

```python
# three_way_match_service.py::_compare_lines():
# Matches invoice lines to fulfillment_order_items by product_id or seller_offer_id
# Checks: quantity equality, unit_price within tolerance_bps, product identity
# Mismatch at line level → result="mismatch" even when document totals match
```

---

## Security Constraints (Must remain in effect)

- Payment/fulfillment success must be durable BEFORE external carrier booking
- Do NOT put carrier network calls inside the customer payment DB transaction
- Never generate a new carrier idempotency key on retry
- Default adapter behavior: REJECT unless verification is explicitly implemented
- Do not use Python `hash(raw_payload)` as fallback event identity — require a stable provider event ID
- `commission_minor = (gross_minor * rate_bps) // 10_000` — integer division, rounds down toward supplier
- Do NOT create final supplier payable merely because the customer paid
- Never UPDATE previous ledger entries. Never DELETE ledger history
- NEVER swallow settlement UNIQUE violations
- Do NOT implement real AloPeyk/Post/Tipax/etc. carrier APIs
- REAL PROVIDER INTEGRATIONS: NOT IMPLEMENTED
- Do NOT fabricate real APIs for Holo/Sepidar/Rahkaran/GS1/Moadian/any bank or ERP
- Secrets must NEVER be shown after storage
- Supplier A must never inspect or trigger Supplier B connector
- Never mutate live catalogue directly on upload before validation/confirmation
- Do NOT add uncontrolled AI matching to financial/inventory mutations
- NO FLOAT MONEY ANYWHERE
- DO NOT START PHASE 7

---

## Remaining Limitations (Honest)

- Real knowledge source adapters (GS1, Digikala, manufacturer feeds) are NOT implemented
- Only `mock_catalogue` knowledge source is active; real adapters require manual `knowledge_sources` table seeding
- `field_provenance.value_text` stores text only; consumers must cast numeric values
- `push_stock_update` on MockErpV2Connector returns a mock dict — no real ERP writes
- Carrier booking (`AloPeyk`, `Post`, `Tipax`) is not implemented — shipping APIs are stubs
- Real PSP/bank reconciliation requires a real PSP provider settlement file; only MockPSP format is supported
- `three_way_match.exception_id` is written back only when the exception idempotency key matches exactly one row; if no exception was created (e.g. result = within_tolerance), it remains NULL
- Settlement UNIQUE violations are surfaced but not auto-resolved
