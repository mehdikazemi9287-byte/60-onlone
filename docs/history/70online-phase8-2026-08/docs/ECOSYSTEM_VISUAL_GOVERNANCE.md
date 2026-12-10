# Ecosystem Visual Governance
## 60online · Tazhban · CheckLine — Brand Alignment Guidelines

---

## 1. Product Family Overview

| Product | Domain | Primary Color | Secondary Color |
|---------|--------|--------------|----------------|
| **60online** | Commerce Marketplace + Org Purchasing + Supplier Network | Blue (#034EA2) | Deep Navy (#162A4E) |
| **Tazhban** | Organizational Welfare, Tourism, Travel & Events | Purple (#6B3FA0) | Emerald Green (#1A7A4A) |
| **CheckLine** | Travel, Tourism & Digital Travel Services | Amber (#D97706) | Charcoal (#2D3748) |

---

## 2. Product Descriptions

### 2.1 60online
A unified commerce marketplace serving:
- **Consumers** — direct product browsing and purchasing
- **Employees** — org-credit purchasing within budget rules
- **Organizations** — bulk procurement, budget control, approval workflows
- **Suppliers** — onboarding, order management, settlement, dispatch

60online is not exclusively a "B2B marketplace" or "organizational marketplace" — it spans consumer, enterprise, and supplier commerce in a single platform.

### 2.2 Tazhban
Tazhban focuses on organizational welfare and lifestyle services:
- Employee benefit management
- Tourism packages and travel planning
- Event ticketing and cultural activities
- Welfare fund management

Primary: Purple (#6B3FA0) · Secondary: Emerald Green (#1A7A4A)

### 2.3 CheckLine
CheckLine is a travel and tourism platform offering:
- Digital travel services and booking
- Tourism product discovery
- Travel-related commerce

Primary: Amber (#D97706) · Secondary: Charcoal (#2D3748)

---

## 3. Color Strategy

### 3.1 Why Blue for 60online

**Blue (#034EA2)** was selected as the 60online primary because:
- It is the actual 60online logo color — not an invented palette.
- Blue reads as trustworthy, credible, and institutional — appropriate for commercial transactions at all scales.
- Contrast ratio on white: 7.2:1 — WCAG AAA for normal text, AA for large text and UI components.
- It is visually distinct from Tazhban's purple and CheckLine's amber in multi-product contexts.

**Deep Navy (#162A4E)** as secondary:
- Anchors the product in enterprise and institutional credibility.
- The blue + navy combination creates visual depth without proliferating accent colors.

### 3.2 Ecosystem Color Safety Zones

Products must NOT use each other's primary colors as their own primary:
- 60online must not use Tazhban's purple (#6B3FA0) as primary.
- Tazhban must not use 60online's blue (#034EA2) as primary.
- CheckLine must not use blue or purple as primary.

Neutral sharing is acceptable: grays, neutrals, and semantic colors (red/green for errors/success) may be shared.

---

## 4. Typography Alignment

All ecosystem products use **Vazirmatn** as the primary Persian typeface:
- Consistent reading experience across products
- Shared font caching benefit for return visitors
- Unified text rendering quality
- 60online self-hosts Vazirmatn WOFF2 for offline resilience

Weight scale (300, 400, 500, 600, 700) is consistent across all three products.

---

## 5. Shared Design Primitives

| Pattern | 60online | Tazhban | CheckLine |
|---------|---------|---------|----------|
| Border radius (card) | 12px | 12px | 10px |
| Spacing grid | 4px | 4px | 4px |
| Shadow style | Soft, blue-tinted | Soft, multi-layer | Flat + border |
| RTL support | Full | Full | Full |
| Mobile-first | Yes | Yes | Yes |

---

## 6. Inter-product Integration Points

### 6.1 When 60online integrates with CheckLine
- CheckLine travel widgets appear inside a `.card` with `--surface` background.
- CheckLine amber appears only in status badges, never as a button.
- 60online blue remains dominant in all action contexts.

### 6.2 When 60online syncs with Tazhban
- Financial/welfare data pulled from Tazhban is displayed in 60online's native style (blue accents).
- The purple Tazhban brand may appear as a "powered by Tazhban" attribution in small type.
- Monetary amounts always use 60online's `formatAmount()` function.

### 6.3 Authentication / SSO
- Any SSO login screen is "owned" by whichever product initiated the session.
- 60online owns login for purchases initiated from 60online.

---

## 7. Prohibited Patterns

1. **Mixing primary action colors** — no blue button next to a purple button outside a product-switcher context.
2. **Using brand colors as status colors** — do not use CheckLine amber as "in-progress" in 60online.
3. **Mismatched font weights** — H1 is weight 700 in all products.
4. **Dark-mode inconsistency** — if dark mode is added, all three products adopt it simultaneously.
5. **Using "۷۰آنلاین" or "70online"** — the correct brand is 60online / ۶۰ آنلاین everywhere.

---

## 8. Implementation Notes

**60online CSS location:** `frontend/public/styles.css`

All design tokens are CSS custom properties — updating a single token value cascades automatically.

**Tazhban and CheckLine** maintain their own separate CSS files. Token values are documented here for coordination, not shared via a common file.
