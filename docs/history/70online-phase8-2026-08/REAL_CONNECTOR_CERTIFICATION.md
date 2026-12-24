# Real Connector Certification Guide

## Implementation Status Taxonomy

Each connector type has an `implementation_status` derived from the registry:

| Status | Meaning | Can Activate? |
|---|---|---|
| `not_implemented` | No adapter code; no-op base class only | No — finalises as `inactive` |
| `mock` | In-process simulator for tests | Tests only — not production |
| `manual` | Human-operated; no outbound API calls | Yes — safe for production |
| `stub` | Adapter exists but calls a hardcoded test endpoint | Staging only |
| `sandbox_verified` | Adapter tested against provider's sandbox with real credentials | Yes — staging/pre-prod |
| `production_verified` | Adapter tested against provider's production API with real credentials | Yes — production |

**Current registry status (Phase 8):**

| Connector | Status | Notes |
|---|---|---|
| `MANUAL` | `manual` | Safe for production |
| `MOCK_ERP` | `mock` | Test environment only |
| `CSV_IMPORT` | `manual` | Human-uploaded CSV; safe for production |
| `XLSX_IMPORT` | `manual` | Human-uploaded XLSX; safe for production |
| All others | `not_implemented` | No adapter code |

---

## Certification Checklist

Before promoting a connector to `sandbox_verified`:

- [ ] Provider API documentation reviewed and linked in connector adapter file
- [ ] Credentials obtained from provider (sandbox environment)
- [ ] No credentials committed to version control (use `credential_ref` field)
- [ ] All connector push/pull methods implemented with error handling
- [ ] Idempotency keys used on all outbound API calls
- [ ] Adapter test suite written covering success, failure, timeout, and rate-limit paths
- [ ] `push_order()` tested against sandbox: acknowledges correctly
- [ ] `push_inventory()` tested against sandbox: acknowledges correctly
- [ ] Dead-letter replay tested: re-delivers the same event idempotently
- [ ] Secret sanitization verified: `api_key` and related fields never appear in logs or DB

Before promoting to `production_verified`:

- [ ] All `sandbox_verified` checks passed
- [ ] Production credentials obtained and stored in secrets manager (Vault / KMS)
- [ ] Production API rate limits documented and respected in adapter
- [ ] Rollback plan for connector failure documented
- [ ] Circuit breaker tested: opens after N consecutive failures
- [ ] Load test: sustained 100 events/minute for 30 minutes without errors

---

## Contract Test Harness

Each adapter must pass the contract test suite at `backend/tests/test_connector_certification.py`:

```bash
cd backend
python -m unittest tests.test_connector_certification -v
```

The contract tests verify:
1. `adapter.capabilities()` returns a dict with `implementation_status`
2. `adapter.push_order({})` raises `NotImplementedError` or returns `{"acknowledged": True/False}`
3. `adapter.push_inventory([])` raises `NotImplementedError` or returns `{"acknowledged": True/False}`
4. Adapter does not make outbound HTTP calls (mocked in tests)

---

## Adding a New Connector

1. Create `backend/app/adapters/connectors/<name>.py` implementing `BaseConnectorAdapter`
2. Register in `backend/app/adapters/connectors/registry.py`
3. Add to `list_connector_types()` with correct `implementation_status`
4. Write unit tests covering all `BaseConnectorAdapter` methods
5. Update this document with the new connector's certification status
6. Do NOT activate the connector (`connector_accounts` row with `status='active'`) until `sandbox_verified`

---

## Secret Management

Connectors must never store raw credentials in `connector_accounts.config_json`. Instead:

- Use `credential_ref` to store an opaque reference key pointing to a secrets manager entry (Vault, AWS Secrets Manager, GCP Secret Manager)
- The `SecretResolver` interface (to be implemented in a future phase) resolves `credential_ref` to the actual credential at adapter call time
- The recursive sanitizer `_sanitize_config()` in `connector_wizard.py` ensures raw secrets are never written to the DB

---

## Fabrication Policy

No real vendor API was called, simulated, or fabricated during Phase 8. All adapters invoked in tests are either the MANUAL connector (no-op) or MOCK_ERP (in-process simulator). No external HTTP calls were made. No credentials were used.
