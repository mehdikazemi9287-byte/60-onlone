# Brief for Stitch wave 3 agents (2026-11-30)

You are a dedicated agent for the 60Online (شصت‌آنلاین) repo. Goal of wave 3: finish every remaining Stitch screen (see `docs/design/STITCH-COVERAGE-2026-11-29.md`, rows still ⬜/🟡) and the missing backend APIs behind them, so the site is complete. Docs/report text you write into the repo: Persian.

## Repo / branch
- Your OWN worktree: `/home/claude/wt/<area>` with YOUR_BRANCH `feat/stitch-w3-<area>-2026-11-30` checked out from `release/2026-11-30-w2` (= live production + docs). Work ONLY there (absolute paths). Never edit `/home/claude/60-onlone` or other `/home/claude/wt/*` dirs — other agents work in parallel. Record `git status --short`, branch, HEAD before/after.
- `frontend/node_modules` and `tools/stitch-render/node_modules` are SHARED symlinks: NEVER run npm ci/install/uninstall. Backend python deps are installed system-wide.
- Read first: `AGENTS.md`, `LESSONS.md` (if present), the rules section of `docs/design/STITCH-COVERAGE-2026-11-29.md`, `docs/design/stitch/AGENT-BRIEF.md` (wave 1 brief — its design, verify and deliver sections still apply), `docs/decisions/2026-11-30-owner-decisions.md`, and the REPORT.md of wave 2 areas in `docs/design/stitch/impl/{home2,ops2,org2}/` to reuse their components (`components/stitch/ops/OpsUi.tsx` etc.).

## Differences from wave 1
- Backend changes ARE allowed in your scope (wave 3 must add the missing APIs). Follow existing patterns in `backend/app` (blueprints in `app/api/v1`, services, `@require_auth`, audit log, idempotency). New tables only via a new SQL migration with YOUR assigned number in `backend/migrations/` plus the PostgreSQL twin in `backend/migrations_postgresql/` (see `backend/_gen_pg_migrations.py` and how 0086 was done). Additive migrations only (no drop/rename/delete).
- Add backend tests in `backend/tests/test_w3_<area>.py`; run them and the related existing tests (`cd backend && python3 -m pytest -q tests/<files>`). Run the full suite once at the end if it takes < 10 min and report the result honestly.
- Protected: homepage (`app/page.tsx`, `components/home/*`) and pack builder UI — do not change them; also don't change `Header.tsx`, `Footer.tsx`, `layout.tsx` files, `globals.css`, `tailwind.config.ts` unless your scope explicitly says so.

## Owner's business rules (must hold)
- Personal and organizational are two separate worlds. Visitors/ordinary customers never see org prices, bulk buying or org panels. Org panel + org prices only for roles `organization_admin`, `procurement_agent`, `organization_finance` of that org; `employee` sees only «مزایای پرسنل». See `backend/app/services/price_entitlement.py`, `shopping_mode.py`.
- Never fabricate data (prices, counts, ratings, names, images, phones, stats). No API → hide, honest empty state, or «به‌زودی», and list it in your report.
- Every object read by id must be scoped to its owner/tenant/mode; never return internal fields (cost price, commission, supplier share) to customers; idempotency keys compared with request hash; no network calls inside DB locks; Persian digits normalised, not stripped.
- SEO baseline for any public page you touch: server-rendered main text, one H1, unique title/description, canonical, alt text, real 404 (`notFound()`), JSON-LD only from real fields.
- Never delete repo files. No deploys, no server access, no merging, push only YOUR_BRANCH.

## Deliver
- Commits with author `git -c user.name="Claude" -c user.email="noreply@anthropic.com" commit`, message ending with:
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_013GiGkgX8wf97wBL45cPCA6
- `docs/design/stitch/impl/w3-<area>/REPORT.md` (Persian): routes/APIs done, Stitch screens used, differences and why, hidden elements, migrations, QA table (command → PASS/FAIL/NOT_RUN), screenshots (desktop 1440 + mobile 390 per route, PNG in the same folder), remaining work.
- Push: `git -c push.negotiate=true push -u origin YOUR_BRANCH` (on HTTP 429 sleep 10s, retry max 5).
- Final message to the supervisor (English, ≤15 lines): branch, HEAD sha, done, QA results, blockers.
