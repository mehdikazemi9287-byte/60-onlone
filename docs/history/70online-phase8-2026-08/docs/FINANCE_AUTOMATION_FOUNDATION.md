# Finance Automation Foundation — 60online Marketplace

## Overview

Phase 6 introduces the finance automation foundation for the 60online marketplace.
This system automates invoice processing, three-way matching, and reconciliation.

## Architecture

```
Finance Automation
  ├── Invoice Capture (InvoiceCaptureAdapter)
  │     ├── MockOcrAdapter — simulated OCR for testing
  │     └── (future) real OCR, email parsing, EDI adapters
  ├── Three-Way Match (three_way_match_service.py)
  │     ├── procurement_order (what was ordered + price agreed)
  │     ├── supplier_invoice (what supplier billed)
  │     └── fulfillment_order (what was received)
  └── Reconciliation (reconciliation_service.py)
        ├── reconciliation_batches (PSP/bank import)
        └── reconciliation_items → match against payments table
```

## Money Representation

**Critical invariant:** All monetary amounts are stored as INTEGER Rials (minor units).

| Column | Type | Example |
|--------|------|---------|
| `total_minor` | INTEGER | `1000000` = 1,000,000 Rials |
| `subtotal_minor` | INTEGER | `900000` = 900,000 Rials |
| `tax_minor` | INTEGER | `100000` = 100,000 Rials |
| `unit_price_minor` | INTEGER | `50000` = 50,000 Rials |
| `line_total_minor` | INTEGER | `500000` = 500,000 Rials |
| `amount_minor` | INTEGER | `1000000` = 1,000,000 Rials |

**Never use REAL/FLOAT/DOUBLE for money.**

## Invoice Service

Located at `backend/app/services/invoice_service.py`.

### Creating an invoice

```python
from app.services.invoice_service import create_invoice

result = create_invoice(
    conn,
    supplier_id=1,
    invoice_number="INV-2024-001",
    invoice_date="2024-01-15",
    lines=[
        {
            "description": "محصول الف",
            "quantity": 10,
            "unit_price_minor": 50000,
            "line_total_minor": 500000,
        }
    ],
    source_type="manual",
    created_by="admin",
)
# Returns: {"invoice": {"id": 1, "status": "pending", ...}}
```

### Duplicate detection

The system automatically detects duplicate invoices using a SHA-256 hash of
`{supplier_id}:{invoice_number}:{invoice_date}:{total_minor}`.

Duplicate invoices are stored with `status="duplicate"`, `is_duplicate=1`,
and `duplicate_of_id` pointing to the original.

## Three-Way Match Service

Located at `backend/app/services/three_way_match_service.py`.

```python
from app.services.three_way_match_service import perform_match

result = perform_match(
    conn,
    supplier_id=1,
    procurement_order_id=1,
    invoice_id=1,
    fulfillment_order_id=1,
    tolerance_bps=100,   # 1% tolerance (100 basis points)
)
```

### Match results

| Result | Description |
|--------|-------------|
| `matched` | All three amounts agree exactly |
| `within_tolerance` | Difference within `tolerance_bps` (default 1%) |
| `mismatch` | Difference exceeds tolerance |
| `missing_document` | One or more documents not found |

### Tolerance calculation

```
diff_bps = (max_amount - min_amount) * 10000 / max_amount
if diff_bps == 0: "matched"
elif diff_bps <= tolerance_bps: "within_tolerance"
else: "mismatch"
```

`diff_bps` and `match_confidence_bps` are stored as INTEGER basis points.

## Reconciliation Service

Located at `backend/app/services/reconciliation_service.py`.

### Workflow

1. **Import**: Upload PSP/bank statement items into a reconciliation batch
2. **Run**: Match items against payments and settlement_batches tables
3. **Review**: Review matched/unmatched items

```python
from app.services.reconciliation_service import create_batch, import_items, run_matching

# 1. Create batch
batch = create_batch(conn, batch_ref="PSP-2024-01-001", source_type="psp_statement")

# 2. Import items
import_items(conn, batch_id=batch["id"], items=[
    {"external_ref": "TXN-001", "amount_minor": 1000000, "transaction_date": "2024-01-15"},
    ...
])

# 3. Run matching
result = run_matching(conn, batch_id=batch["id"])
# Returns: {"matched": 45, "unmatched": 5, "total": 50}
```

### API endpoints

```
POST /api/v1/reconciliation/batches          — create batch
GET  /api/v1/reconciliation/batches          — list batches
GET  /api/v1/reconciliation/batches/{id}     — get batch
POST /api/v1/reconciliation/batches/{id}     — import items
POST /api/v1/reconciliation/batches/{id}/run — run matching
```

## Invoice Capture Adapter

Located at `backend/app/adapters/invoice/`.

### MockOcrAdapter

```python
from app.adapters.invoice.mock_ocr import MockOcrAdapter

adapter = MockOcrAdapter()

# Process raw bytes (simulates OCR)
result = adapter.capture(b"some pdf bytes")
# Returns normalized invoice dict with integer amounts

# Normalize a dict (validates and converts)
normalized = adapter.capture({"total_minor": 1000000, ...})
```

### Implementing a real OCR adapter

1. Create `backend/app/adapters/invoice/my_ocr.py`
2. Inherit from `InvoiceCaptureAdapter`
3. Implement `capture(source) -> dict` — always return `total_minor` as INTEGER
4. Register in `backend/app/adapters/invoice/registry.py`

## Database Schema

Migration 0013 creates:

- `procurement_orders` — purchase agreements with agreed prices
- `supplier_invoices` — invoices received from suppliers
- `supplier_invoice_lines` — line items on invoices
- `three_way_matches` — match records linking order/invoice/fulfillment
- `reconciliation_batches` — imported statement batches
- `reconciliation_items` — individual statement items

All money columns use INTEGER type. Confidence stored as `match_confidence_bps INTEGER`.

## Testing

```bash
cd backend
python3 -m unittest tests.test_finance_automation -v
python3 -m unittest tests.test_migration_0013 -v
```
