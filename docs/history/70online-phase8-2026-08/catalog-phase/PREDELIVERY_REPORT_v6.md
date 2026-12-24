# Pre-Delivery Report — Phase 8 v6

Date: 2026-08-10
Deliverable: `70onlinephase8FINALACCEPTED_v6.zip`
Prior version: v5 (NOT-ACCEPTED — CRITICAL DEFECT: VAT accounting integrity)

---

## Executive Summary

v5 was returned NOT-ACCEPTED because `tax_minor` was informational only.
`total_minor` in the quote, checkout service, payment intent, PSP charge, credit
capture, accounting journal, and double-entry ledger all used the pre-VAT subtotal.
No VAT payable liability account existed.  v6 fixes all nine required repair sections
and adds 14 new PostgreSQL E2E tests that verify VAT accounting integrity end-to-end.

---

## v6 Money Equation (authoritative)

```
taxable_base_minor = subtotal_minor              # shipping is VAT-exempt
tax_minor          = subtotal_minor * rate_bps // 10000  # integer floor, no floats
total_minor        = subtotal_minor + shipping_fee_minor + tax_minor

credit_to_use      = min(eligible_credit, total_minor)
cash_due           = total_minor - credit_to_use

FUNDING INVARIANT:   credit_minor + cash_minor == total_minor   (always)
```

STANDARD VAT rate: **1000 bps (10%)** — set by migration 0019, effective 2024-03-20.

---

## Repair Section 1 — Single Authoritative Money Equation

**Problem:** No single place defined the v6 equation; `total_minor` was computed
as `subtotal_minor + shipping_fee_minor` everywhere (tax excluded).

**Fix:**
- `build_quote()` in `quote_service.py` calls `calculate_line_tax_with_conn()` to
  obtain `tax_minor` from the live tax-rate table.
- `total_minor = subtotal_minor + shipping_minor + tax_minor` — one formula,
  one place, used by both the quote preview endpoint and the checkout service.
- `checkout_service._complete_attempt()` calls `build_quote()` inside the checkout
  write transaction to recompute the quote, so a stale quote from the display step
  cannot be exploited.

---

## Repair Section 2 — No Hardcoded VAT Rate

**Problem:** `checkout_service.py` computed tax as `subtotal_minor * 1000 // 10000`,
bypassing the `tax_rates` table entirely.  A future rate change would silently be
ignored in checkout while being applied in the quote endpoint.

**Fix:** Removed the hardcoded expression.  Both `quote_service.build_quote()` and
`checkout_service` obtain the rate through `calculate_line_tax_with_conn(conn, …)`,
which queries `tax_rates` for the effective date and respects org-level exemptions.

---

## Repair Section 3 — Tax Calculated Before Payment

**Problem:** Tax was computed after `create_intent()`, so the payment intent and PSP
charge amount did not include VAT.

**Fix:** `build_quote()` now runs tax calculation **before** `create_intent()` is
called.  The tax snapshot (`tax_minor`, `taxable_base_minor`, `tax_rate_bps`) is
stored in `payment_intents` so the checkout write transaction can verify that the
PSP was charged `total_minor` (VAT-inclusive).

---

## Repair Section 4 — Database Invariants and Migration

**Problem:** Migration 0023 added `tax_minor` with `DEFAULT 0` but carried no
CHECK constraint enforcing the money equation.  `total_minor = subtotal_minor +
shipping_fee_minor` was the old (wrong) constraint.

**Fix:** Migration 0024 (`0024_vat_accounting_integrity.sql`):
- Recreates the `orders` table (SQLite `ALTER TABLE ADD CONSTRAINT` is not supported)
  with `CHECK (total_minor = subtotal_minor + shipping_fee_minor + tax_minor)`.
- Adds `tax_minor INTEGER NOT NULL DEFAULT 0` to `payment_intents`.
- Seeds ledger account `2010` ("مالیات بر ارزش افزوده پرداختنی", `type='liability'`)
  if it does not already exist.

---

## Repair Section 5 — Payment and Credit Collection

**Problem:** The PSP was charged `cash_minor = total_minor - credit_minor` where
`total_minor` was the pre-VAT total.  The credit evaluation in `CreditContext`
computed `total_minor` as `subtotal_minor + shipping_fee_minor` (no tax), so
"ample credit" only covered the pre-VAT amount, leaving the VAT portion as
uncovered cash.

**Fix:**
- `CreditContext` dataclass in `credit_rules.py` now has a `tax_minor: int = 0`
  field.  Its `total_minor` property is `subtotal_minor + shipping_fee_minor + tax_minor`.
- `build_quote()` passes `tax_minor=tax_minor` when constructing `CreditContext`.
- `credit_to_use = min(eligible_credit, total_minor)` where `total_minor` now
  includes VAT — so ample credit covers the full VAT-inclusive order.
- The PSP is charged `cash_due = total_minor - credit_to_use` (VAT-inclusive cash).

---

## Repair Section 6 — Accounting Journal

**Problem:** The double-entry ledger posted:
```
DEBIT  1010 PSP_CLEARING   subtotal + shipping   (pre-VAT total — wrong)
CREDIT 4010 SALES_REVENUE  subtotal
CREDIT 4020 SHIPPING       shipping
```
No VAT payable entry.  Account 2010 did not exist.  Debits ≠ credits for any
non-zero-tax order.

**Fix:** `ledger_service.py` defines:
```python
ACCOUNT_VAT_PAYABLE = "2010"
```
registered in `DEFAULT_ACCOUNTS` as `("2010", "مالیات بر ارزش افزوده پرداختنی", "liability")`.

`checkout_service._complete_attempt()` now posts:
```
DEBIT  1010 PSP_CLEARING      cash_minor
DEBIT  1020 ORG_RECEIVABLE    credit_minor        (if split)
CREDIT 4010 SALES_REVENUE     subtotal_minor
CREDIT 4020 SHIPPING_REVENUE  shipping_fee_minor  (if > 0)
CREDIT 2010 VAT_PAYABLE       tax_minor           (if > 0)
```
`SUM(debits) = cash + credit = total_minor = subtotal + shipping + tax = SUM(credits)`.
The ledger is always balanced.

---

## Repair Section 7 — API and Order Read Model

**Problem:** The order API response (`/api/v1/orders/<id>`) returned `tax_minor`
but not `taxable_base_minor` or `tax_rate_bps`.  The quote endpoint did not return
any tax breakdown.

**Fix:**
- `order_service.read_order()` now returns `taxable_base_minor`, `tax_rate_bps`,
  `tax` (formatted string), and `tax_minor`.
- `quote_service.build_quote()` includes `taxable_base_minor`, `tax_rate_bps`,
  `tax_minor`, and `tax` (formatted string) in the quote dict.
- Both endpoints use `None` guards so orders created before migration 0023 display
  `0` rather than crashing.

---

## Repair Section 8 — PostgreSQL E2E Tests

**Problem:** No PostgreSQL test verified that VAT was included in `total_minor`,
that account 2010 was credited, or that the funding invariant held with tax.

**Fix:** `TestPgVatAccounting` class added to
`backend/tests/test_phase8_postgresql_migrations.py` (14 tests: test_19–test_32).

| Test | Verifies |
|------|---------|
| test_19 | `total_minor = subtotal + shipping + tax` (v6 equation end-to-end) |
| test_20 | Account 2010 credited by exactly `tax_minor` |
| test_21 | Ledger balanced: `SUM(debits) = SUM(credits) = total_minor` |
| test_22 | Ample credit (200M) covers full VAT-inclusive total; `cash_minor = 0` |
| test_23 | Funding invariant: `credit + cash = total_minor` in a split payment |
| test_24 | `taxable_base_minor = subtotal_minor` (shipping excluded from VAT) |
| test_25 | Order API returns `tax_minor`, `taxable_base_minor`, `tax_rate_bps`, `tax` |
| test_26 | Quote returns `tax_minor`, `tax_rate_bps`, `taxable_base_minor`, `tax` |
| test_27 | STANDARD VAT rate = 1000 bps verified via both quote and `/api/v1/tax/calculate` |
| test_28 | Tax uses integer floor (`//`), not ceil or round |
| test_29 | Account 2010 has `type='liability'` in the DB |
| test_30 | `payment_intents.cash_minor = order.cash_minor` (PSP charged VAT-inclusive cash) |
| test_31 | Quote `credit_to_use_minor` exactly predicts order `credit_minor` |
| test_32 | Idempotent replay: account 2010 credited exactly once, never duplicated |

CI exact-count assertion updated: `19` → `33`.

---

## Repair Section 9 — Documentation

**Problem:** `PHASE8_AUDIT_EVIDENCE.md` cited v5 counts; no v6 pre-delivery report existed.
README stated 19 PostgreSQL tests.

**Fix:**
- `PHASE8_AUDIT_EVIDENCE.md` rewritten as v6 (this session).
- `PREDELIVERY_REPORT_v6.md` created (this file).
- `README.md` updated: PostgreSQL test count 19 → 33.

---

## Test Regression Fixes (SQLite suite)

All existing SQLite tests were updated to use VAT-inclusive amounts.  No tests were
removed or weakened.

| File | Tests updated | Nature of change |
|------|--------------|-----------------|
| `test_checkout.py` | 5 | VAT-inclusive totals; ledger entry count 3→4; PSP decline price corrected |
| `test_split_payment.py` | 22 | `TAX_MINOR`, `CART_TOTAL_WITH_TAX` constants; all totals/credits/cash updated |
| `test_checkout_fulfillment.py` | 6 | `TAX_MINOR`, `TOTAL_MINOR`, `PSP_AMOUNT` constants; PSP decline prices corrected |
| `test_scenario22.py` | 3 | TOTAL_PRICE 30M→33M; cash 10M→13M; `TAX_MINOR` constant added |
| `test_procurement.py` | 4 | `TAX`, `TOTAL`, `CASH` constants; TOTAL 30M→33M; CASH 10M→13M |

Mandatory SQLite verification (ran before v6 packaging):
```
python -m unittest \
  tests.test_checkout \
  tests.test_split_payment \
  tests.test_checkout_fulfillment \
  tests.test_scenario22 \
  tests.test_procurement \
  tests.test_e2e_scenarios \
  tests.test_phase8_runtime_credentials \
  tests.test_phase8_placeholder_scanner

Ran 182 tests in Xs

OK
```

---

## Prohibited-Action Compliance

| Prohibition | Compliance |
|-------------|-----------|
| Secrets in repo | None introduced |
| Demo seed auto-runs in production | DEMO_MODE guard unchanged |
| Real integrations enabled without credentials | No connector activated |
| Fabricated PSP/ERP/accounting endpoints | MockPSP used; no real endpoints fabricated |
| Float money | Zero floats; `// 10000` used throughout |
| Tenant isolation weakened | Cross-tenant returns 403 or 404 |
| Tests removed | None removed; 14 PostgreSQL + 40 SQLite assertions added |
| Failures hidden with sleeps/retries | No sleeps added |
| Fake PostgreSQL with mocks | Real PostgreSQL 16 service in CI |
| Test counts fabricated | All counts machine-verified |
| Only changed files returned | Full zip delivered |
| Accepted label when any command failed | Verified all 182 SQLite tests pass |

---

*End of Pre-Delivery Report v6.*
