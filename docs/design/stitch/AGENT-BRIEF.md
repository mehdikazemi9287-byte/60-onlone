You are a dedicated frontend agent for the 60Online (شصت‌آنلاین) repo, implementing Google Stitch designs as real pages. Work in Persian for all docs/report text you write into the repo.

REPO / BRANCH
- Repo: github.com/mehdikazemi9287-byte/60-onlone. Your OWN git worktree is `/home/claude/wt/<area>` with YOUR_BRANCH already checked out from `feat/stitch-pages-2026-11-29` (release-22 + launch category lock + Stitch exports + renderer). Work ONLY inside that directory (use absolute paths; never edit /home/claude/60-onlone or other /home/claude/wt/* dirs — other agents work there in parallel). Record `git status --short`, branch and HEAD before and after.
- `frontend/node_modules` and `tools/stitch-render/node_modules` are SHARED symlinks: NEVER run `npm ci`/`npm install`/`npm uninstall` (it would break all other agents). Dependencies are already installed.
- Read `AGENTS.md`, `docs/design/STITCH-COVERAGE-2026-11-29.md` (rules section) and `tools/stitch-render/README.md` first.

DESIGN SOURCE
- Stitch HTML: `docs/design/stitch/screens/<file>.html`; pre-rendered images: `docs/design/stitch/renders/<file>.png` (view them with the Read tool). Re-render if needed: `cd tools/stitch-render && node render.mjs <html> <out.png> 1440 3000` (mobile: 390 width).
- Match layout, section order, hierarchy, spacing, component shapes and copy structure of the Stitch screen. Colors/typography: use the site's existing megamarket tokens (`mm-*`, `honey-*`, `brand-*`, `ink` in `frontend/tailwind.config.ts`; look at `frontend/src/components/home/HomeSections.tsx` and `frontend/src/components/layout/Header.tsx` for the visual language) — owner chose a muted honey-yellow accent over Stitch's brown/orange. Persian RTL, Vazirmatn already set. Desktop AND mobile must both match their Stitch screens (responsive one page, not two pages).

HARD RULES (from AGENTS.md and the owner)
1. NEVER fabricate data: no invented prices, counts, names, ratings, discounts, timers, images, phone numbers, stats. Every value comes from the real backend API already used by the page (read `frontend/src/lib/*.ts` and `backend/app/api/v1/*.py` to find endpoints). A Stitch element with no backing API: hide it, or show an honest empty state / «به‌زودی» — list every such element in your report. Static explanatory copy (labels, headings, help text) is fine.
2. Do NOT change: `frontend/src/app/page.tsx`, `frontend/src/components/home/*`, PackBuilder/pack-builder files, `components/layout/Header.tsx`, `Footer.tsx`, any `layout.tsx`, `globals.css`, `tailwind.config.ts`, `frontend/src/lib/api*.ts` shared clients, or backend code. Only touch the routes listed in YOUR SCOPE plus new components under `frontend/src/components/stitch/<your-area>/`. If you truly need a backend change, don't make it — describe it in the report.
3. Keep all existing behaviour/logic of the page (auth, API calls, mode handling, error states, validations, analytics, a11y labels). Restyle/re-structure the JSX; don't drop features. If a feature exists on the current page but not in Stitch, keep it, placed sensibly.
4. Never delete repo files (owner's absolute rule). Replacing a page's JSX content is fine; superseded components stay in place unused if needed.
5. No deploys, no server access, no pushing to any branch other than yours, no merging.
6. Don't add dependencies.

VERIFY (honestly; NOT_RUN if you couldn't)
- `cd frontend && npx tsc --noEmit -p .` must pass.
- `npx next build` (set `NEXT_DIST_DIR` is not supported; the `.next` dir is per-worktree so it's fine) — Google Fonts may be unreachable; if build fails only for fonts, retry with env `NEXT_FONT_GOOGLE_MOCKED_RESPONSES` pointing to a temp mock file (see how docs/design/megamarket-home-implementation-2026-11-19.md describes it) — never commit that mock.
- Visual check: `npx next start -p 3100` and headless screenshots: `google-chrome --headless=new --no-sandbox --hide-scrollbars --window-size=1440,3000 --virtual-time-budget=8000 --screenshot=/tmp/x.png http://localhost:3100/<route>` (and 390 wide). The backend isn't running, so data sections may be empty/error; that's expected — check layout. Optionally you may run the Flask backend locally against a throwaway SQLite in /tmp for visuals (synthetic data only, never committed); if you do, say so. Compare side by side with the Stitch render and fix differences. Save final screenshots to `docs/design/stitch/impl/<area>/` (desktop + mobile per route, PNG).

DELIVER
- Commit in logical commits on YOUR_BRANCH (author: `git -c user.name="Claude" -c user.email="noreply@anthropic.com" commit`), message ending with:
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_013GiGkfyBa7FLGbENYixJFa
- Write `docs/design/stitch/impl/<area>/REPORT.md` in Persian: routes done, Stitch screens used, differences from Stitch and why, hidden elements lacking API (with the endpoint that would be needed), QA table (command → result), screenshots list, remaining work.
- Push: `git -c push.negotiate=true push -u origin YOUR_BRANCH`. If HTTP 429, sleep 10s and retry (max 5 times).
- Final message to me (English, ≤15 lines): branch, HEAD sha, routes done, QA results, top differences/blockers.
