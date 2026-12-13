# Stitch «پک‌ها» (/pack-builder) — 2026-12-13

Reference: Stitch screens `_17` (desktop, newest), `_6` (previous desktop), `_10` (mobile). Owner explicitly allowed a new look for the pack builder; logic unchanged.

## Files
- New: `frontend/src/components/packs/PacksPage.tsx` (page: navy intro «پک‌های یلدا و خانوار» → «پک‌های آماده» → «پک‌ساز — پک خودت را بساز»)
- New: `frontend/src/components/packs/PackBuilderStitch.tsx` (editor; logic is a verbatim copy of `home/PackBuilderInteractive.tsx`)
- New: `PackReadyCard.tsx`, `PackSelectPanel.tsx`, `stitch-tokens.ts` (Stitch colors #0A2735/#FF6D41/#004E72/#F2C14E)
- Changed: `frontend/src/app/pack-builder/page.tsx` (route now renders `PacksPage`; metadata text)
- Kept, not deleted, not modified: `PackStudio.tsx`, `PackBuilderInteractive.tsx`, `PackGridCard.tsx`, `PackSummaryPanel.tsx`, `StudioHero.tsx` (still used by /yalda and other routes)

## Logic preserved
Same draft storage keys, `?pack=/?group=/?mode=` handling, pending/saved draft swap, selection + min order qty, customize dialog, compare (max 4), budget builder + 60AI intent parser, exact totals, two steps before cart (بررسی پک → «تأیید پک و افزودن به سبد»), personal/organizational channel rules, `PackOrgRequest`, org-only procurement box. API payload strings were not changed.

## Real data
- Ready packs: real `/storefront/packs` + item photos (quality-gated). Stitch sample packs/prices/photos NOT used.
- Pack builder catalog: real `/storefront/products` + `/storefront/taxonomy`; prices from live product pages.
- No section shows invented data; empty/error states are honest.

## Checks
- `npx tsc --noEmit -p .` = PASS
- `npx next lint --file` (6 changed files) = PASS
- `next build` / browser QA = NOT_RUN (shared CPU, API not reachable from here)

## Wording «سبد آماده» → «پک» (follow-up commit, display text only; API payloads untouched)
Done in `Steps` (PackStudio), `BudgetBuilder`, `PackCustomizeDialog`, `ProcurementServices`; «سبد خرید» kept.

## Ideas for the owner
1. Rename «سبد آماده» → «پک» inside BudgetBuilder/CustomizeDialog/Steps too (text only) after approval.
2. Mark a «پک یلدا» group/badge from the backend (`occasion=yalda`) so the yalda packs appear first in Azar.
3. Show a real photo per pack (pack cover image field in admin) instead of item collage.
4. One-click "add ready pack to cart" for retail packs with full live prices (still with the confirm step).
5. Save-to-account button directly in the pack builder side panel.
