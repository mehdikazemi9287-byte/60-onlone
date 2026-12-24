# 60online Design System — v3.0
**Brand: 60online · Primary: #034EA2 · Font: Vazirmatn (self-hosted) · RTL · Mobile-First**

---

## 1. Color Tokens

### 1.1 Primary: 60online Blue

Built around the 60online logo blue `#034EA2`.

| Token | Hex | Usage |
|-------|-----|-------|
| `--c-blue-900` | `#011A3C` | Deepest ink |
| `--c-blue-800` | `#022C5E` | `--brand-ink` — pressed state, emphasis |
| `--c-blue-700` | `#023D80` | Hero gradient, credit card gradient |
| `--c-blue-600` | `#034EA2` | **PRIMARY ACTION** — buttons, links, active nav |
| `--c-blue-500` | `#0A5FC4` | Hover intermediate |
| `--c-blue-400` | `#1E78E0` | Mid-weight decoration |
| `--c-blue-300` | `#5099F0` | Large text decoration |
| `--c-blue-200` | `#90BEF8` | Borders, soft accents |
| `--c-blue-100` | `#C5DCFC` | `--brand-mid` |
| `--c-blue-50`  | `#EBF2FF` | `--brand-soft` — background tints |

### 1.2 Secondary: Deep Navy

| Token | Hex | Usage |
|-------|-----|-------|
| `--c-navy-900` | `#090E1E` | Darkest |
| `--c-navy-800` | `#0F1B36` | Dark backgrounds |
| `--c-navy-700` | `#162A4E` | `--navy` — brand text, headings |
| `--c-navy-600` | `#1D3866` | Hero gradient end |
| `--c-navy-200` | `#7A96BF` | Subdued |
| `--c-navy-100` | `#C0CFDF` | Border on navy surfaces |
| `--c-navy-50`  | `#EEF2F9` | Light navy surface |

### 1.3 Accent: Teal (controlled use only)

Teal is a tertiary accent — never used as a primary action color.

| Token | Hex | Usage |
|-------|-----|-------|
| `--c-teal-600` | `#0E7566` | Accent highlight only |
| `--c-teal-50`  | `#F0F8F6` | — |

### 1.4 Semantic Colors

| Intent | Token | Hex |
|--------|-------|-----|
| Success | `--c-success` | `#156D3E` |
| Warning | `--c-warning` | `#7A4F00` |
| Error | `--c-error` | `#A8202A` |
| Info | `--c-info` | `#034EA2` (same as brand) |

### 1.5 Mapped Design Tokens

```css
--brand:       var(--c-blue-600)   /* #034EA2 — primary action */
--brand-ink:   var(--c-blue-800)   /* pressed / emphasis */
--brand-soft:  var(--c-blue-50)    /* background tint */
--brand-mid:   var(--c-blue-100)   /* border on soft */
--navy:        var(--c-navy-700)   /* brand text */
```

---

## 2. Typography

**Font**: Vazirmatn — self-hosted WOFF2, Farsi-Digits variant (crisp Persian numerals).

Font files in `frontend/public/fonts/`:
- `Vazirmatn-FD-300.woff2` — Light
- `Vazirmatn-FD-400.woff2` — Regular
- `Vazirmatn-FD-500.woff2` — Medium
- `Vazirmatn-FD-600.woff2` — SemiBold
- `Vazirmatn-FD-700.woff2` — Bold
- `Vazirmatn-Variable.woff2` — Variable (100–900)

Fallback chain: `"Vazirmatn", Tahoma, "Segoe UI", system-ui, sans-serif`

Google Fonts imported as offline fallback at end of `@font-face` block.

### Scale

| Token | Size | Usage |
|-------|------|-------|
| `--f-display` | 2rem | Hero headlines |
| `--f-h1` | 1.5rem | Page titles |
| `--f-h2` | 1.1875rem | Section headers |
| `--f-h3` | 1rem | Sub-section |
| `--f-body` | 0.9375rem | Body text |
| `--f-sm` | 0.8125rem | Labels, captions |
| `--f-xs` | 0.6875rem | Meta, timestamps |
| `--f-price` | 1.0625rem | Price display |
| `--f-data` | 0.875rem | Table data |
| `--f-caption` | 0.75rem | Fine print |

---

## 3. Spacing (4px Grid)

```
--sp-1: 4px    --sp-2: 8px    --sp-3: 12px   --sp-4: 16px
--sp-5: 20px   --sp-6: 24px   --sp-8: 32px   --sp-10: 40px   --sp-12: 48px
```

---

## 4. Brand Identity

### 4.1 Logo / Wordmark

The 60online brand mark consists of:
1. **Logomark**: Rounded-square badge (`#034EA2`) containing `۶۰` in white bold Vazirmatn
2. **Wordmark**: `۶۰` in `--brand` blue + `آنلاین` in `--navy`

Rendered by `mountChrome()` in `ui.js` as inline SVG — no external image file.

### 4.2 Class Structure

```html
<a class="brand" href="index.html">
  <span class="brand-mark"><!-- SVG logomark --></span>
  <span class="brand-name">
    <span class="brand-60">۶۰</span>
    <span class="brand-online">آنلاین</span>
  </span>
</a>
```

### 4.3 No Permanent Subtitle

The `«مارکت‌پلیس سازمانی»` subtitle has been removed from the core logo identity.
60online serves consumers, employees, organizations, procurement teams, and suppliers.
A fixed segment subtitle misrepresents the platform.

---

## 5. Navigation Icons

All structural navigation uses inline SVG (stroke-based, 24×24, `stroke-width: 1.75`).
No emoji in tabbar or header buttons.

| Icon | Usage |
|------|-------|
| `icons.home()` | Home tab |
| `icons.search()` | Search tab |
| `icons.cart()` | Cart tab |
| `icons.wallet()` | Credit/Wallet tab |
| `icons.orders()` | Orders tab |
| `icons.user()` | Account (authenticated) |
| `icons.login()` | Login (guest) |

---

## 6. Component Library

### `.btn` variants
```
.btn           primary blue
.btn.secondary white + border
.btn.ghost     transparent + blue border
.btn.navy      deep navy fill
.btn.danger    red text, no fill
.btn.danger-fill  red fill
.btn.sm / .lg / .block / .icon-only
```

### `.product` card
Supports: `image_url` (real image), `image_emoji` (emoji), or SVG placeholder fallback.
Additional fields: `brand`, `supplier_name`, `credit_eligible`.

### `.pill` status badges
```
.paid/.delivered/.success   green
.pending/.processing        amber
.cancelled/.rejected        red
.fulfilling/.dispatched     blue
.neutral/.open              navy-tint
```

### `.wizard-stepper` — states: `done`, `active`, (pending)

### `.exception-card` — severity: `critical`, `high`, `medium`, `low`

### `.metric-card` — `.accent`, `.accent-warn`, `.accent-danger`

---

## 7. Layout System

```
.container      max 1160px, centered, side padding
.grid           2→3→4→5 columns responsive
.stat-grid      2→3→4 columns
.stack          vertical, 12px gap
.row            flex row, 12px gap
.row.between    space-between
```

---

## 8. Accessibility

- Focus ring: `outline: 3px solid var(--brand)` on all interactive elements
- `aria-current="page"` on active tabbar link
- `role="search"`, `role="alert"`, `role="status"`, `aria-live="polite"`
- Touch target minimum: `--tap: 44px`
- WCAG AA: `#034EA2` on white = 7.2:1 (AAA)

---

## 9. File Locations

- CSS: `frontend/public/styles.css`
- Fonts: `frontend/public/fonts/` (WOFF2, self-hosted)
- Shared components: `frontend/src/ui.js`
- API client: `frontend/src/api.js`
