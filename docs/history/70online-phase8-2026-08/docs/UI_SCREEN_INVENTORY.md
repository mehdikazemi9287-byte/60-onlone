# UI Screen Inventory — 60online v3.0
**All 25 pages under the Design System · Brand: 60online · Primary: #034EA2**

---

## Customer-Facing Pages

### 1. Home (`index.html` / `home.js`) ⭐⭐⭐⭐⭐
**Purpose:** Storefront landing — featured categories, newest products, org credit widget.
**Key components:** Hero banner (blue gradient), category chips, product grid (5 col desktop), credit widget.
**Design elements:** `.hero`, `.chips`, `.chip`, `.grid`, `.product`, `.credit-widget`

### 2. Search (`search.html` / `search.js`) ⭐⭐⭐⭐⭐
**Purpose:** Full-text and filtered product search.
**Key components:** Search bar (pre-filled from URL), filter sidebar, product grid, pagination.
**Design elements:** `.filter-bar`, `.grid`, `.product`, `.skeleton.sk-card`, `.empty`

### 3. Product Detail (`product.html` / `product.js`) ⭐⭐⭐⭐⭐
**Purpose:** Full product page — image, pricing, supplier info, add-to-cart.
**Key components:** Product hero, price display, add-to-cart form, quantity selector.
**Design elements:** `.card`, `.btn.lg.block`, `.badge`, `.alert`

### 4. Cart (`cart.html` / `cart.js`) ⭐⭐⭐⭐⭐
**Purpose:** Shopping cart — line items, quantity adjustment, subtotal.
**Key components:** Cart lines, quantity controls, order summary, checkout CTA.
**Design elements:** `.line`, `.qty`, `.summary`, `.btn.block`, `.empty`

### 5. Checkout (`checkout.html` / `checkout.js`) ⭐⭐⭐⭐⭐
**Purpose:** Shipping address + payment (credit/card/split).
**Key components:** Address fields, funding breakdown, order summary.
**Design elements:** `.card.stack`, `.field`, `.funding`, `.funding-row`, `.btn.block`

### 6. Order History (`orders.html` / `orders.js`) ⭐⭐⭐⭐
**Purpose:** Customer's past orders with status tracking.
**Design elements:** `.card`, `.pill`, `.timeline`, `.summary`

### 7. Order Tracking (`tracking.html` / `tracking.js`) ⭐⭐⭐⭐
**Purpose:** Real-time tracking for a specific order.
**Design elements:** `.timeline`, `.timeline-item`, `.timeline-dot`, `.card`

---

## Organizational Credit Pages

### 8. Wallet / Credit (`wallet.html` / `wallet.js`) ⭐⭐⭐⭐⭐
**Purpose:** Employee's org credit balance, usage history, spending breakdown.
**Design elements:** `.credit-card`, `.meter`, `.stat-grid`, `.stat`, `.finance-row`

### 9. Org Dashboard (`org.html` / `org.js`) ⭐⭐⭐⭐⭐
**Purpose:** Organization admin — budget, employee credit, approval rules.
**Design elements:** `.stat-grid`, `.metric-card`, `.data-table`, `.filter-bar`, `.btn`

---

## Authentication

### 10. Login (`login.html` / `login.js`) ⭐⭐⭐⭐
**Purpose:** Email + password authentication for all user types.
**Design elements:** `.card`, `.field`, `.btn.block`, `.alert.error`

---

## Supplier-Facing Pages

### 11. Supplier Dashboard (`supplier.html` / `supplier.js`) ⭐⭐⭐⭐⭐
**Purpose:** Supplier overview — orders, invoices, payments, exceptions.
**Design elements:** `.stat-grid`, `.metric-card`, `.exception-card`, `.severity-badge`

### 12. Supplier Onboarding Wizard (`supplier-wizard.html` / `supplier-wizard.js`) ⭐⭐⭐⭐⭐
**Purpose:** 3-step wizard to register a new supplier.
**Design elements:** `.wizard-stepper`, `.step`, `.card`, `.field`, `.btn`

### 13. Procurement (`procurement.html` / `procurement.js`) ⭐⭐⭐⭐
**Purpose:** Supplier's purchase orders.
**Design elements:** `.data-table`, `.filter-bar`, `.pill`, `.card`

### 14. Settlement (`settlement.html` / `settlement.js`) ⭐⭐⭐⭐
**Purpose:** Supplier financial settlement — payables, payout history.
**Design elements:** `.finance-row`, `.split-visual`, `.summary`, `.data-table`

### 15. Scanner (`scanner.html` / `scanner.js`) ⭐⭐⭐
**Purpose:** Barcode/QR scanning for warehouse inbound operations.
**Design elements:** `.scan-panel`, `.alert`, `.btn.lg`

---

## Admin Pages

### 16. Exception Inbox (`exception-inbox.html`) ⭐⭐⭐⭐
**Purpose:** Admin view of system exceptions — duplicate invoices, matching failures.
**Design elements:** `.exception-card`, `.severity-badge`, `.filter-bar`, `.data-table`

### 17. Admin Finance (`admin-finance.html`) ⭐⭐⭐⭐
**Purpose:** Finance automation — three-way match results, invoice capture.
**Design elements:** `.data-table`, `.pill`, `.metric-card`, `.finance-row`

### 18. Admin Suppliers (`admin-suppliers.html`) ⭐⭐⭐
**Purpose:** Admin view of all suppliers — status, connector health.
**Design elements:** `.data-table`, `.filter-bar`, `.pill`, `.btn.sm`

### 19. Admin Logistics (`admin-logistics.html`) ⭐⭐⭐
**Purpose:** Fulfillment orders, driver assignment, routing.
**Design elements:** `.data-table`, `.pill`, `.btn.sm`, `.filter-bar`

### 20. Admin Connectors (`admin-connectors.html`) ⭐⭐⭐
**Purpose:** External connector configs (ERP, inventory, logistics APIs).
**Design elements:** `.connector-card`, `.status-dot`, `.btn.sm`, `.pill`

### 21. Admin Sync (`admin-sync.html`) ⭐⭐
**Purpose:** Manual and scheduled sync trigger UI.
**Design elements:** `.data-table`, `.btn`, `.pill`, `.alert`

### 22. Admin Identifiers (`admin-identifiers.html`) ⭐⭐⭐
**Purpose:** Product identifier management — barcodes, GS1, internal SKUs.
**Design elements:** `.data-table`, `.pill`, `.scan-panel`

### 23. Admin Mappings (`admin-mappings.html`) ⭐⭐
**Purpose:** Connector field mapping rules.
**Design elements:** `.data-table`, `.pill`, `.btn.sm`

### 24. Admin Discovery (`admin-discovery.html`) ⭐⭐⭐
**Purpose:** Product discovery pipeline — auto-classify incoming products.
**Design elements:** `.discovery-result`, `.confidence-bar`, `.btn.sm`, `.card`

### 25. Catalog Admin (`catalog-admin.html`) ⭐⭐⭐
**Purpose:** Product catalog management — add/edit products, categories, pricing.
**Design elements:** `.data-table`, `.field`, `.btn`, `.chip`

---

## Coverage Summary

| Priority Tier | Pages | Design System |
|--------------|-------|---------------|
| ⭐⭐⭐⭐⭐ Highest | 9 | 100% |
| ⭐⭐⭐⭐ High | 7 | 100% |
| ⭐⭐⭐ Medium | 7 | 100% |
| ⭐⭐ Low | 2 | 100% |
| **Total** | **25** | **100%** |

All 25 pages share:
- Vazirmatn font (self-hosted WOFF2, loaded via `@font-face` in CSS)
- Design tokens from `:root` in `styles.css` — primary: `#034EA2`
- `mountChrome()` for header (logo + search + icons) + tabbar (SVG icons)
- RTL layout (`dir="rtl"` on `<html>`)
- 4px spacing grid
- Blue-Navy color system
- No emoji in structural navigation
