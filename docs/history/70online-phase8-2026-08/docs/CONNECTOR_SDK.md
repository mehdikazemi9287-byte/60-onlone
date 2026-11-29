# Connector SDK — 60online Marketplace

## Overview

The Connector SDK defines the interface between the 60online marketplace platform
and external ERP/inventory systems. All connectors implement the `ConnectorAdapter`
ABC and are registered in the connector registry.

## Architecture

```
ConnectorAdapter (ABC)
  ├── MockErpConnector      — small deterministic dataset for unit tests
  ├── MockErpV2Connector    — 10,000 deterministic products, pagination, outage sim
  └── (future) SapConnector, OdooConnector, ...
```

**Do NOT implement real AloPeyk, Sepidar, Rahkaran, Holo, Odoo, or SAP APIs.**
Real connector types appear in the table below as "NOT IMPLEMENTED".

## ConnectorAdapter ABC

Located at `backend/app/adapters/connectors/base.py`.

### Required methods

| Method | Signature | Description |
|--------|-----------|-------------|
| `pull_products` | `(offset, limit) -> dict` | Paginated product pull |
| `push_stock_update` | `(items) -> dict` | Update stock levels (write-capable connectors) |
| `health_check` | `() -> dict` | Connectivity check |

### Built-in methods (base class provides defaults)

| Method | Signature | Description |
|--------|-----------|-------------|
| `capabilities` | `() -> dict` | Returns `{"connector_type": self.adapter_name}` with feature flags |
| `pull_products_all` | `() -> Generator` | Memory-efficient generator; default streams via `pull_products` |

The base `capabilities()` method returns `{"connector_type": self.adapter_name}`.
Subclasses should override to add feature flags.

## MockErpV2Connector

The reference large-scale connector for integration testing and performance benchmarks.

```python
from app.adapters.connectors.mock_erp_v2 import MockErpV2Connector

connector = MockErpV2Connector(config={})
# Paginated
page = connector.pull_products(offset=0, limit=100)
# {"items": [...], "total": 10000, "offset": 0, "limit": 100}

# Generator (memory-bounded — processes all 10K without loading into RAM)
for product in connector.pull_products_all():
    process(product)

# Capabilities
connector.capabilities()
# {"connector_type": "MOCK_ERP_V2", "supports_pagination": True,
#  "supports_push": True, "supports_health": True}
```

### Product shape

```python
{
    "code": "ERP-00042",            # str — ERP item code (unique)
    "barcode": "6260000000042",     # str — EAN-13 compatible
    "name": "محصول ERP 42",        # str — Persian product name
    "category": "الکترونیک",       # str — one of 50 Persian categories
    "price_minor": 43000000,       # int — price in Rials (minor units, INTEGER)
    "stock": 42,                   # int — current stock level
    "unit": "عدد",                 # str — unit of measure
    "weight_grams": 420,           # int — weight in grams
}
```

**Critical:** `price_minor` is always an INTEGER (Rials). Never use REAL/FLOAT for money.

### Simulation flags

```python
# Simulate connector outage
connector = MockErpV2Connector(config={"simulate_outage": True})
connector.pull_products(0, 10)  # raises ConnectorOutageError

# Inject malformed first item
connector = MockErpV2Connector(config={"inject_malformed": True})
page = connector.pull_products(0, 10)
page["items"][0]  # {"code": "MALFORMED", "broken": True}
```

## Registry

Located at `backend/app/adapters/connectors/registry.py`.

```python
from app.adapters.connectors.registry import get_connector

# connector_account row has type="MOCK_ERP", config={"dataset": "large"}
connector = get_connector(connector_account)
# Returns MockErpV2Connector when dataset=="large"
```

### Supported connector types

| Type | Dataset | Implementation | Status |
|------|---------|----------------|--------|
| `MOCK_ERP` | `products`, `electronics`, `food` | MockErpConnector | Active |
| `MOCK_ERP` | `large` | MockErpV2Connector (10K products) | Active |
| `MANUAL` | — | No connector (manual entry only) | Active |
| `SEPIDAR` | — | NOT IMPLEMENTED | Do not fabricate |
| `RAHKARAN` | — | NOT IMPLEMENTED | Do not fabricate |
| `SAP` | — | NOT IMPLEMENTED | Do not fabricate |

## Implementing a new connector

1. Create `backend/app/adapters/connectors/my_erp.py`
2. Inherit from `ConnectorAdapter`
3. Implement `pull_products`, `push_stock_update`, `health_check`
4. Override `capabilities()` to add feature flags beyond the base dict
5. Optionally implement `pull_products_all` as a generator for large catalogs
6. Register in `registry.py` under the new connector type string
7. **Run `ConnectorCertificationHarness` against the new adapter** before claiming it is production-ready (see below)

## ConnectorCertificationHarness (VERIFIED — Blocker 9)

Located at `backend/app/adapters/connectors/certification_harness.py`.

The harness is a reusable, adapter-agnostic certification suite. It is NOT
coupled to `MockErpV2` — it can be instantiated with any `ConnectorAdapter`.

```python
from app.adapters.connectors.certification_harness import ConnectorCertificationHarness
from app.adapters.connectors.mock_erp_v2 import MockErpV2Connector

adapter = MockErpV2Connector(config={})
harness = ConnectorCertificationHarness(adapter, verbose=False)

# Run all 9 checks
report = harness.run_all()
# {
#   "passed": True,
#   "total": 9,
#   "passed_count": 9,
#   "failed_count": 0,
#   "skipped_count": 0,
#   "failures": [],
#   "results": [{"check": "capabilities", "status": "pass"}, ...]
# }

# Or run individual checks
harness.check_capabilities()    # raises CertificationFailure on fail
harness.check_schema()          # price_minor is int, items have required keys
harness.check_pagination()      # page 1 and page 2 have no overlap
harness.check_idempotency()     # same request returns same items
harness.check_failure_isolation()  # outage sim doesn't break original adapter
harness.check_malformed_data_isolation()  # malformed injection is contained
harness.check_credential_redaction()  # capabilities() hides secrets
harness.check_health()          # returns dict with "healthy" bool
harness.check_generator_interface()  # pull_products_all() is a generator
```

### CertificationFailure exception

```python
from app.adapters.connectors.certification_harness import CertificationFailure
# Subclass of AssertionError — raised when a certification check fails
```

### Certification checks (9)

| Check | What it verifies |
|-------|-----------------|
| `capabilities` | Returns non-empty dict with `connector_type` key |
| `schema` | Items have `code` and `price_minor`; price_minor is int not float |
| `pagination` | Page 1 and page 2 items share no codes (no overlap) |
| `idempotency` | Same request on the same adapter returns identical items |
| `failure_isolation` | OutageError adapter doesn't corrupt the original adapter |
| `malformed_data_isolation` | Malformed injection adapter doesn't break original |
| `credential_redaction` | capabilities() doesn't expose password/secret/token/api_key |
| `health` | health_check() returns dict containing `healthy` bool |
| `generator_interface` | pull_products_all() returns an iterator that yields items |

### Usage in tests

```python
# tests/test_certification_harness.py — 9 tests (VERIFIED)
class TestConnectorCertificationHarness(AppTestCase):
    def test_mock_erp_v2_passes_all_checks(self):
        adapter = MockErpV2Connector(config={})
        harness = ConnectorCertificationHarness(adapter)
        report = harness.run_all()
        self.assertTrue(report["passed"])
        self.assertEqual(report["failed_count"], 0)
```

Run:
```bash
cd backend && python3 -m unittest tests.test_certification_harness -v
```

## Security invariants

- Supplier A must never inspect or trigger Supplier B's connector.
- Secrets must NEVER be shown after storage — `check_credential_redaction` enforces this.
- Default adapter behavior: REJECT unless verification is explicitly implemented.

## Limitations (honest)

- Only `MOCK_ERP` connector types are implemented in the shipped codebase.
- `push_stock_update` on `MockErpV2Connector` returns a mock success dict — no
  real ERP writes occur.
- `check_failure_isolation` and `check_malformed_data_isolation` in the harness
  require the adapter to support `config={"simulate_outage": True}` and
  `config={"inject_malformed": True}` respectively; adapters without these flags
  will have those checks skipped.
