---
name: "۶۰آنلاین — Design System"
description: "Warm, orderly, and chic Persian RTL marketplace design system for ۶۰آنلاین built on deep navy, terracotta orange CTA, deep ocean blue, muted gold, and warm off-white surfaces."
---

## Overview

**۶۰آنلاین** is a general Persian online marketplace designed to feel calmer, warmer, and more curated than traditional high-density marketplaces. Rather than competing for attention with loud banners, grey-blue utility chrome, or repetitive category blocks, the interface relies on generous warm off-white breathing room, crisp white product cards, and a disciplined navy-and-orange hierarchy.

The visual personality is **warm, compact, chic, and editorial**:
- **Directionality:** Full Right-to-Left (`dir="rtl"`, `lang="fa"`).
- **Target Audience:** Urban Iranian shoppers seeking everyday essentials, electronics, home goods, and lifestyle products in a trustworthy, uncluttered environment.
- **Do's and Don'ts:**
  - **DO** use `dir="rtl"` on `<html>` and load `Vazirmatn` from Google Fonts for every text element.
  - **DO** keep every category, link, and product entry strictly unique across the page—never repeat categories or links across navigation, bento strips, or footer.
  - **DO NOT** introduce grey-blue backgrounds, neon gradients, heavy drop shadows, or busy promotional clutter.
  - **DO NOT** use `backdrop-blur` or glassmorphism on headers or cards.

## Colors

The palette is strictly anchored to six brand colors: deep **Navy** (`#0A2735`) as the primary structural and typographic anchor, **Orange CTA** (`#FF6D41`) reserved exclusively for primary conversion actions, **Deep Blue** (`#004E72`) for trust badges and secondary interactive accents, **Soft Muted Yellow** (`#F2C14E`) for curated highlights and ratings, **Warm Off-White** (`#F6F4EF`) as the page canvas, and **Pure White** (`#FFFFFF`) for elevated product and category cards.

```yaml
colors:
  navy: "#0A2735"
  on-navy: "#FFFFFF"
  orange-cta: "#FF6D41"
  on-orange-cta: "#0A2735"
  deep-blue: "#004E72"
  on-deep-blue: "#FFFFFF"
  muted-yellow: "#F2C14E"
  on-muted-yellow: "#0A2735"
  warm-bg: "#F6F4EF"
  on-warm-bg: "#0A2735"
  surface-card: "#FFFFFF"
  on-surface-card: "#0A2735"
  navy-muted: "#304A59"
  warm-border: "#E4E2DD"
  warm-tint: "#F2F1EC"
  peach-soft: "#FFDBD1"
  on-peach-soft: "#0A2735"
  error: "#BA1A1A"
  on-error: "#FFFFFF"
```

## Typography

All interface copy uses **Vazirmatn** (weights 400, 500, 600, 700, 800), chosen for its balanced Persian letterforms, crisp tabular numerals (`tabular-nums`), and effortless legibility at compact marketplace densities.

```yaml
typography:
  display-lg:
    fontFamily: "Vazirmatn"
    fontSize: 36px
    fontWeight: 800
    lineHeight: 48px
  display-lg-mobile:
    fontFamily: "Vazirmatn"
    fontSize: 28px
    fontWeight: 800
    lineHeight: 38px
  headline-lg:
    fontFamily: "Vazirmatn"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 34px
  headline-md:
    fontFamily: "Vazirmatn"
    fontSize: 18px
    fontWeight: 700
    lineHeight: 28px
  title-md:
    fontFamily: "Vazirmatn"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 24px
  body-md:
    fontFamily: "Vazirmatn"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 22px
  body-sm:
    fontFamily: "Vazirmatn"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 20px
  label-lg:
    fontFamily: "Vazirmatn"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
  label-sm:
    fontFamily: "Vazirmatn"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
```

## Layout & Spacing

Desktop web layouts target a `1440px` viewport with a centered `max-w-[1320px]` container and `24px` horizontal page padding, ensuring a calm, compact rhythm without edge-to-edge crowding. Built on a strict 4px/8px grid.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 40px
  page-margin: 24px
```

## Elevation & Depth

Depth is achieved through **tonal surface contrast** and **low-contrast warm outlines** rather than heavy drop shadows. White cards (`surface-card`) sit cleanly over the warm off-white canvas (`warm-bg`) with a subtle `1px` `warm-border` (`#E4E2DD`). Interactive hover states gently lift contrast or border tone without jarring elevation jumps.

## Shapes

Corners are refined and approachable—soft enough to feel warm and modern, structured enough to keep product grids orderly.

```yaml
rounded:
  sm: 6px
  DEFAULT: 10px
  md: 14px
  lg: 18px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Motion is crisp, tactile, and restrained. Hover transitions on buttons and product cards complete in `150ms` using `ease-out`, animating only `transform`, `opacity`, and color properties.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **Tone of voice:** Calm, respectful, direct Persian. Avoid exaggerated sales hype ("فوق‌العاده!", "ارزان‌ترین در ایران!"). Prefer clear, trustworthy phrasing ("ارسال سریع ۶۰دقیقه‌ای", "تضمین اصالت کالا", "انتخاب‌های برگزیده امروز").
- **Numbers & Currency:** Use Persian digits or clean `tabular-nums` with «تومان» clearly separated from the figure.
- **Uniqueness Rule:** Every category, navigation item, product title, and footer link appears **at most once** on the entire page.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Searchbar** → `@components/searchbar.html` — `searchbar-standard`, `searchbar-with-suggestions`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
