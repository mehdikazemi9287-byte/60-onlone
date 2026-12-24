# Phase 7 — Final Accepted Audit Evidence

Generated: 2026-08-09  
Repository: 60onlinephase7FINALACCEPTED  
Build lineage: Phase 7 SECURITY-REPAIRED-FINAL → Three-Blocker Repair → Final Verification → Secret Sanitization Repair  
Connector Wizard Contract Version: 3.1  
Outbox Worker Contract Version: 1.0

---

## 1. Migration Verification (clean-room, fresh empty SQLite database)

```
$ cd backend
$ python -c "
import tempfile, os, sys; sys.path.insert(0, '.')
from app.core.config import Settings; from app.main import create_app
from app.core.migrator import upgrade, current_version

tmpdir = tempfile.mkdtemp(prefix='60online-final-verify-')
settings = Settings(secret_key='final-verify-secret',
    database_url=f'sqlite:///{tmpdir}/final.db', jwt_algorithm='HS256',
    access_token_ttl_seconds=3600, currency='IRR', currency_exponent=0,
    payment_provider='mock', credit_provider='mock',
    cors_origins=('http://localhost:3000',))
app = create_app(settings=settings)
with app.app_context():
    from app.core.db import _get_db
    db = _get_db()
    first = upgrade(db)
    with db.read_transaction() as conn:
        fk = conn.execute('PRAGMA foreign_key_check').fetchall()
        integrity = conn.execute('PRAGMA integrity_check').fetchall()
    head = current_version(db)
    second = upgrade(db)
    print('Migrations applied:', first)
    print('FK violations:', len(fk))
    print('Integrity check:', integrity[0][0])
    print('Migration head:', head)
    print('Second run:', second)
"

Migrations applied: ['0001', '0002', '0003', '0004', '0005', '0006', '0007',
  '0008', '0009', '0010', '0011', '0012', '0013', '0014', '0015', '0016',
  '0017', '0018', '0019', '0020', '0021']
FK violations: 0
Integrity check: ok
Migration head: 0021
Second run: []
```

No schema change was required for this security micro-repair — the fix is entirely
in application code. Migration 0021 remains the latest migration.

---

## 2. Compile check

```
$ python -m compileall -q app tests
Exit code: 0   (no syntax errors in any file)
```

---

## 3. Changed Files

### New files
| File | Purpose |
|------|---------|
| `backend/migrations/0021_extend_connector_types.sql` | Extends connector_accounts CHECK; adds idempotency_key to integration_events |
| `backend/tests/test_tax_org_scope.py` | Blocker 1: 12 tax org-scope tests |
| `backend/tests/test_outbox_fanout.py` | Blocker 2: 16 outbox fan-out tests |
| `backend/tests/test_connector_wizard_registry.py` | Blocker 3: 11 connector wizard registry tests |
| `backend/tests/test_connector_wizard_secret_safety.py` | **NEW — Security repair: 53 recursive sanitization tests** |

### Modified files
| File | Change |
|------|--------|
| `backend/app/api/v1/connector_wizard.py` | **Secret sanitization repair (v3.1):** replaced flat `_strip_secrets()` with recursive, case-insensitive `_sanitize_config()` + `_normalise_key()`. Added `_parse_config_from_request()` for type-validated extraction. Applied at all 6 trust boundaries. Non-dict config → 422. Excessive depth → 422. |
| `backend/app/api/v1/tax.py` | Server-side org scope validation |
| `backend/app/services/integration_event_service.py` | `fan_out_business_event()` — per-connector fan-out with idempotency keys |
| `backend/app/services/outbox_worker.py` | Unknown event types fail-closed (raise RuntimeError) |
| `backend/app/services/checkout_service.py` | ORDER_CREATED uses `fan_out_business_event` |
| `backend/app/services/fulfillment_service.py` | FULFILLMENT_CREATED uses `fan_out_business_event` |
| `backend/app/services/inventory_source_service.py` | STOCK_UPDATED uses `fan_out_business_event` |
| `backend/app/services/price_source_service.py` | PRICE_UPDATED uses `fan_out_business_event` |
| `backend/requirements.txt` | Added `openpyxl==3.1.5` |
| `backend/tests/test_procurement.py` | Fixed `UPDATE ... LIMIT 1` → portable `WHERE id=?` |
| `README.md` | Updated to Phase 7 Final Accepted |

---

## 4. Security Micro-Repair: Recursive Secret Sanitization

**File:** `backend/app/api/v1/connector_wizard.py`

### What was wrong

The previous `_strip_secrets()` removed only top-level, exact, case-sensitive keys
from a flat dict.  These payloads bypassed sanitization:

```
{"credentials": {"api_key": "NESTED_SECRET"}}   # nested — not removed
{"API_KEY": "CASE_SECRET"}                        # uppercase — not removed
{"token_value": "TOKEN_SECRET"}                   # missing from _SECRET_FIELDS
{"access_token": "SECRET"}                        # missing from _SECRET_FIELDS
```

### What was implemented

**`_normalise_key(key)`** — canonical form for secret detection:
1. CamelCase split via regex (`ApiKey` → `Api_Key`)
2. Hyphen → underscore (`client-secret` → `client_secret`)
3. Lowercase (`API_KEY` → `api_key`)

**`_SECRET_STEMS`** — complete set of normalised secret key stems:
`password`, `passwd`, `pwd`, `api_key`, `secret`, `token`, `token_value`,
`bearer_token`, `access_token`, `refresh_token`, `private_key`, `rsa_key`,
`webhook_secret`, `client_secret`

`credential_ref` is explicitly NOT a secret stem — it is a safe opaque reference key.

**`_sanitize_config(value, _depth)`** — recursive sanitizer:
- Dicts: strips all keys whose `_normalise_key()` is in `_SECRET_STEMS`; recurses into values
- Lists: recurses into each element
- Tuples: recurses into each element
- Scalars (str, int, float, bool, None): returned as-is
- Depth > `_MAX_CONFIG_DEPTH` (10): raises `ValidationError` — no unbounded recursion
- Never mutates the caller's object

**`_parse_config_from_request(data, field)`** — trust-boundary entry point:
- Missing/None/empty → `{}` (safe default)
- Non-dict → raises `ValidationError` (→ 422, no DB interaction)
- Dict → passes through `_sanitize_config()`

**Applied at all 6 boundaries:**
1. `start_session()` — initial config from POST body
2. `advance_step()` — config from PUT body
3. `test_connection()` — stored step_data before adapter call
4. `complete_session()` — both stored draft and extra config from POST body
5. `_safe_session_response()` — stored step_data before GET response
6. Health-check response — config is not included in the response at all

### Secret-field coverage comparison

| Key pattern | Old (flat, exact) | New (recursive, case-insensitive) |
|---|---|---|
| `api_key` | ✓ | ✓ |
| `API_KEY` | ✗ | ✓ |
| `ApiKey` | ✗ | ✓ |
| `{"credentials": {"api_key": "..."}}` | ✗ | ✓ |
| `token_value` | ✗ | ✓ |
| `access_token` | ✗ | ✓ |
| `refresh_token` | ✗ | ✓ |
| `passwd` | ✗ | ✓ |
| `pwd` | ✗ | ✓ |
| `client-secret` (hyphen) | ✗ | ✓ |
| `[{"api_key": "..."}]` (list) | ✗ | ✓ |
| `credential_ref` | removed | preserved ✓ |
| non-dict config | silent {} | 422 ✓ |
| depth > 10 | unbounded | 422 ✓ |

---

## 5. Security Regression Tests

**File:** `backend/tests/test_connector_wizard_secret_safety.py`
**Tests:** 53 (23 unit + 30 end-to-end through the real Flask app and SQLite DB)

Spec requirements covered:

| Req | Description | Test(s) |
|-----|-------------|---------|
| 1 | Nested api_key not stored | `test_nested_api_key_removed`, `test_nested_api_key_not_in_step_data_json` |
| 2 | Nested client_secret not stored | `test_nested_client_secret_removed`, `test_nested_client_secret_not_in_step_data_json` |
| 3 | Secrets in lists removed | `test_secrets_inside_lists_removed`, `test_list_secrets_not_in_step_data_json` |
| 4 | Uppercase API_KEY removed | `test_uppercase_api_key_removed`, `test_uppercase_api_key_not_in_step_data_json`, `test_case_secret_not_in_*` |
| 5 | CamelCase ApiKey removed | `test_camelcase_api_key_removed` |
| 6 | token_value removed | `test_token_value_removed`, `test_token_value_not_in_*` |
| 7 | access_token / refresh_token removed | `test_access_token_removed`, `test_refresh_token_removed`, `test_access_refresh_not_in_*` |
| 8 | private_key / webhook_secret removed | `test_private_key_removed`, `test_webhook_secret_removed`, `test_private_key_webhook_not_in_*` |
| 9 | Non-secret nested config survives | `test_allowed_nested_config_survives`, `test_non_secret_config_survives_in_config_json` |
| 10 | credential_ref survives | `test_credential_ref_survives`, `test_credential_ref_survives_nested`, `test_credential_ref_survives_in_config_json` |
| 11 | Secrets not in step_data_json | All `*_not_in_step_data_json` tests |
| 12 | Secrets not in connector_accounts.config_json | All `*_not_in_connector_config_json` tests |
| 13 | Secrets not in GET session response | `test_nested_secret_not_in_get_session_response`, `test_case_secret_not_in_get_session_response`, `test_token_value_not_in_get_session_response` |
| 14 | Secrets not in completion response | `test_secret_not_in_completion_response` |
| 15 | Secrets not in health-check response | `test_health_check_does_not_expose_config` |
| 16 | Invalid non-dict config → 422 | `test_string_config_*`, `test_integer_config_*`, `test_list_config_*` |
| 17 | Excessive nesting → 422 | `test_excessive_nesting_raises_validation_error`, `test_excessive_nesting_at_*` |
| 18 | Sanitizer does not mutate input | `test_sanitize_does_not_mutate_input` |
| 19 | Top-level secret removal still works | `test_top_level_password_not_stored`, `test_top_level_api_key_not_stored`, `test_top_level_token_not_stored` |
| 20 | Registry + ownership still enforced | `test_arbitrary_connector_type_still_rejected_422`, `test_cross_user_session_still_returns_404`, `test_unimplemented_connector_still_inactive` |

```
$ python -m unittest tests.test_connector_wizard_secret_safety -v

Ran 53 tests in 37.512s — OK (0 failures, 0 errors, 0 skipped)
```

---

## 6. Full Backend Test Run

All 68 test files (67 previous + 1 new) executed across four batches.
**Total: 1043 tests, 0 failures, 0 errors, 0 skipped.**

```
Batch A — 351 tests, OK:
  test_connector_wizard_secret_safety (53 new),
  test_connector_wizard_registry (11), test_tax_org_scope (12),
  test_outbox_fanout (16), test_phase7_tax, test_phase7_events,
  test_phase7_security, test_phase7_security_repair, test_connectors_phase6,
  test_checkout, test_checkout_fulfillment, test_security, test_org_security,
  test_migration_0014, test_phase7_accounting, test_phase7_circuit_breaker,
  test_phase7_universal_gateway

Batch B — 262 tests, OK:
  test_adapters, test_app_wiring, test_auth_api, test_catalog,
  test_catalog_api, test_config, test_connector_certification, test_credit,
  test_credit_rules, test_identifiers, test_inventory_sources, test_ledger,
  test_logistics, test_mapping_service, test_migration_0008,
  test_migration_0009, test_migration_0010, test_migration_0011,
  test_migration_0012, test_migration_0013

Batch C — 232 tests, OK:
  test_money, test_organizations, test_price_sources, test_procurement,
  test_product_logistics, test_product_resolution, test_reconciliation_v2,
  test_settlement, test_split_payment, test_supplier_ledger, test_sync_engine,
  test_vat_procurement_regression, test_webhook, test_micro_repairs

Batch D — 198 tests, OK:
  test_cart_api, test_invoice_security, test_phase7_import_pipeline,
  test_phase7_logistics, test_phase7_product_identity, test_phase6_scenarios,
  test_scenario22, test_fulfillment_engine, test_finance_automation,
  test_financial_acceptance, test_csv_import, test_xlsx_import,
  test_large_import, test_exception_inbox, test_certification_harness,
  test_e2e_scenarios, test_acceptance_scenario_final

TOTAL: 1043 tests, 0 failures, 0 errors, 0 skipped
```

---

## 7. Frontend Tests

```
$ cd frontend && npm ci
up to date, audited 1 package in 886ms — found 0 vulnerabilities

$ node --test tests/*.test.js
# tests 267
# pass  267
# fail  0
# cancelled 0
# skipped 0
# duration_ms 1958.250
```

---

## 8. Frontend Build

```
$ node build.js

building 70online frontend…
  ✓ 38 modules resolve, 25 pages verified
  ✓ css  44.2 kB -> public/styles.1f69aabc7b.css
  ✓ js   232.4 kB across 38 modules
  ✓ html 25 pages
build succeeded: 64 files in dist/ (170 ms)
```

---

## 9. Fabrication Statement

No real vendor API was called, simulated, or fabricated during this repair.
All adapters invoked in tests are either the MANUAL connector (no-op) or MOCK_ERP (in-process
simulator). No external HTTP calls were made. No credentials were used.
All "SECRET" marker values in test files are clearly artificial test strings, never real credentials.

---

## 10. Remaining Known Limitations

- SQLite is used for persistence; horizontal scaling requires PostgreSQL.
- The outbox worker is a CLI one-shot; periodic scheduling is the caller's responsibility.
- Connectors with `implementation_status='not_implemented'` accumulate `no_subscriber` events
  until a real adapter is implemented.
- `_SECRET_STEMS` covers the declared set; new secret-bearing key names introduced by
  future adapters must be added to that set.
- `datetime.utcnow()` deprecation warnings from older service files are non-blocking and
  outside the scope of this micro-repair.
