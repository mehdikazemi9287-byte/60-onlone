# Product Knowledge Adapter — 60online Marketplace

## Overview

The Product Knowledge Adapter system provides a pluggable interface for enriching
canonical product data from external knowledge sources (GS1 member databases,
manufacturer feeds, marketplace catalogues).

## Architecture

```
ProductKnowledgeSource (ABC)
  ├── MockCatalogueKnowledgeSource  — 10,000 synthetic products for testing
  └── (future) Gs1MemberSource, DigikalaSource, ManufacturerFeedSource
```

## ProductKnowledgeSource ABC

Located at `backend/app/adapters/knowledge/base.py`.

### Class attributes

| Attribute | Type | Description |
|-----------|------|-------------|
| `adapter_key` | `str` | Unique registry key for this adapter |

### Required methods

| Method | Signature | Description |
|--------|-----------|-------------|
| `lookup_by_identifier` | `(identifier_type, identifier_value) -> dict or None` | Find product by barcode, SKU, or ERP code |
| `health_check` | `() -> dict` | Check adapter connectivity |

### Optional methods

| Method | Signature | Description |
|--------|-----------|-------------|
| `capabilities` | `() -> list[str]` | List supported operations |

## MockCatalogueKnowledgeSource

The reference implementation for testing and development.

```python
from app.adapters.knowledge.mock_catalogue import MockCatalogueKnowledgeSource

source = MockCatalogueKnowledgeSource()

# Look up by EAN barcode
product = source.lookup_by_identifier("barcode", "6260000000042")
# Returns:
# {
#     "barcode": "6260000000042",
#     "name": "کالای کاتالوگ 42",
#     "brand": "برند 42",
#     "price_minor": 43000000,    # INTEGER Rials
#     "category": "الکترونیک",
#     "unit": "عدد",
#     "weight_grams": 420,
# }

# Returns None for unknown identifiers
result = source.lookup_by_identifier("barcode", "0000000000000")
# None
```

### Coverage

The mock catalogue covers barcodes `6260000000000` through `6260000009999`
(10,000 products, one per integer index 0-9999).

**Critical:** `price_minor` is always an INTEGER (Rials, minor units). Never use REAL/FLOAT.

## Registry

Located at `backend/app/adapters/knowledge/registry.py`.

```python
from app.adapters.knowledge.registry import KNOWLEDGE_ADAPTERS, get_knowledge_adapter

# Get by key
source = KNOWLEDGE_ADAPTERS["mock_catalogue"]

# Or via helper (raises ValueError for unknown keys)
source = get_knowledge_adapter("mock_catalogue")
```

### Registered adapters

| Key | Status | Description |
|-----|--------|-------------|
| `mock_catalogue` | Active | Synthetic 10K product catalogue |
| `gs1_member` | NOT IMPLEMENTED | GS1 member database lookup — do not claim integration |
| `digikala` | NOT IMPLEMENTED | Digikala product catalogue — do not fabricate |
| `manufacturer_feed` | NOT IMPLEMENTED | Manufacturer GTIN feeds — do not fabricate |

**Do NOT fabricate real GS1/Digikala/Rahkaran/Sepidar/Holo APIs.**

## Integration with product resolution (VERIFIED — Blocker 1 fixed)

The product resolution service (`product_resolution_service.py`) queries knowledge
adapters during barcode resolution. This integration is **fully implemented and
exercised by `tests/test_acceptance_scenario_final.py`**.

Resolution pipeline:

1. Supplier provides a product with barcode `6260000000042`
2. Resolution service calls `_get_active_knowledge_sources(conn)` to query the
   `knowledge_sources` DB table for active adapters (falls back to `["mock_catalogue"]`
   if table is empty)
3. For each adapter: `registry.get_knowledge_adapter(key).lookup_by_identifier(...)`
4. If found: returns enriched dict with `name_fa`, `brand_fa`, fields
5. Enriched fields are persisted to `field_provenance` table (see below)
6. New canonical product is created with enriched name/brand

### Matching priority in resolution service

| Step | Signal | Confidence | Action |
|------|--------|-----------|--------|
| 1 | barcode → `product_identifiers` hit, supplier has offer | 10000 bps | MATCHED |
| 2 | barcode → canonical exists but no offer for this supplier | — | Create new offer (Blocker 2) |
| 3 | ERP code → `connector_erp_mappings` | 9000 bps | MATCHED |
| 4 | Knowledge source lookup | 8000 bps | Create NEW_CANONICAL with enrichment |
| 5 | No signal | — | Create NEW_CANONICAL without enrichment |

**Blocker 2 guarantee:** Two suppliers with the same GTIN each get their own
independent `seller_offers` row. The lookup filters by `supplier_id` so a barcode
that exists for Supplier A does not return Supplier A's offer to Supplier B.

## field_provenance population (VERIFIED — Blocker 8 fixed)

Every field enriched from a knowledge source is written to `field_provenance`:

```sql
-- Schema (migration 0011):
CREATE TABLE IF NOT EXISTS field_provenance (
    entity_type TEXT NOT NULL,
    entity_id   INTEGER NOT NULL,
    field_name  TEXT NOT NULL,
    source_type TEXT NOT NULL,
    source_id   INTEGER,
    value_text  TEXT,
    confidence_bps INTEGER NOT NULL DEFAULT 0,
    captured_at TEXT NOT NULL,
    PRIMARY KEY (entity_type, entity_id, field_name)
);
```

Written by `_persist_field_provenance(conn, entity_type, entity_id, fields,
source_type, source_id, confidence_bps)` using `INSERT OR REPLACE` — idempotent
on re-sync. Verified by `test_acceptance_scenario_final.py::test_field_provenance_persisted`.

## Price and inventory via source model (VERIFIED — Blocker 3 fixed)

The resolution service does **not** write directly to `seller_offers.selling_price_minor`
or `seller_offers.stock_quantity`. Instead:

- Price: `_update_price_via_source_model` → upserts to `price_source_entries`
  → projects authoritative price to `seller_offers`
- Inventory: `_update_inventory_via_source_model` → upserts to `inventory_source_stock`
  → projects stock to `seller_offers`

Both operations use `version` (= `sync_run_id`) for out-of-order protection:
a stale update (lower version than stored) is silently dropped.

## Implementing a new adapter

1. Create `backend/app/adapters/knowledge/my_source.py`
2. Inherit from `ProductKnowledgeSource`
3. Set `adapter_key = "my_source"`
4. Implement `lookup_by_identifier` and `health_check`
5. Add to `KNOWLEDGE_ADAPTERS` dict in `registry.py`
6. Insert a row into `knowledge_sources` table with `adapter_key = "my_source"` and `is_active = 1`
7. Add tests exercising lookup hits, misses, and health_check

## Identifier types

| Type | Format | Example |
|------|--------|---------|
| `barcode` | EAN-13, UPC | `"6260000000042"` |
| `sku` | Alphanumeric | `"SKU-12345"` |
| `erp_code` | ERP-specific | `"ERP-00042"` |
| `gtin` | GTIN-14 | `"06260000000042"` |

## Limitations (honest)

- Real GS1, Digikala, Moadian, and manufacturer-feed adapters are **NOT implemented**.
- Only `mock_catalogue` is active in the shipped codebase.
- `knowledge_sources` table must be seeded manually to activate non-default adapters.
- `field_provenance` stores text values only (`value_text TEXT`); numeric provenance
  requires casting by the reader.
