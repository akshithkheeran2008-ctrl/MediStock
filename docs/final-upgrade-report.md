# MediStock Final Upgrade — Verification Report

Date: 2026-12-09. All data remains simulated demo data. Live demo:
https://medistock-akshith.vercel.app/ · Repository:
https://github.com/akshithkheeran2008-ctrl/MediStock

This report covers the cumulative final upgrades. No evaluator score is
promised or fabricated; every number below was measured locally.

## What was built

1. **Inventory transaction engine** (`src/services/transactions.js`)
   - Atomic transfer execution on cloned inventory, FEFO batch allocation
     preserving expiry, duplicate blocking, negative-inventory prevention,
     structured errors, audit data, full recalculation after approval.
   - TRF-004: Facility B Medicine X 100→79, Facility A 5→26, critical
     count 15→14. Deny moves no stock.

2. **Scenario simulation** (`#/simulation`) and **supply network**
   (`#/network`, accessible SVG + mobile list fallback). Simulations
   deep-clone and never mutate the original dataset.

3. **Backend (implemented locally, not deployed)** — `backend/`
   (Node built-ins only): scrypt login, HMAC session tokens, admin /
   operator / viewer RBAC, SQLite persistence, atomic transfer
   approval/denial, hash-chained audit. Hardened 2026-12-09: dummy scrypt
   verification for unknown users, login-attempt pruning, session-token
   role/lifetime validation, production rejection of demo seed passwords.
   The frontend now has an optional API client (`src/services/api.js`):
   inert unless `VITE_API_URL` is set at build time, in which case it
   health-checks, fetches inventory/transfers, and tries approve/deny via
   the API with graceful fallback to the local engine. `backend/Dockerfile`
   and `render.yaml` make one-click deploy ready (owner host account +
   env secrets required); the backend is still **not deployed**.

4. **MediStock Assistant chatbot** (commits `698bc8c`, `d07cf13`)
   - Floating panel on every page; deterministic answers computed from
     live engine data — critical stockouts, expiry/wastage, pending
     transfers, procurement cost, medicine/facility status, and decision
     explanations ("Why TRF-004?"). No external AI service or API key.
   - Escape closes the panel and returns focus; 44px suggestion chips.

5. **Six-parameter hackathon upgrade** (commit `670c894`)
   - Safety stock `z·σ·√leadTime` (z = 1.65, 95% service level), reorder
     points and below-reorder flags on stockout and procurement rows.
   - Proposals carry transport hours, destination cover after transfer,
     safety stock and reorder point; projected impact reports arrival
     feasibility and total transport time.
   - Chatbot brain refactored into intent handlers; duplicated helpers
     and dead code removed.

6. **Transport feasibility classification**
   - Every proposal is explicitly `FEASIBLE` or `LATE`, with
     `arrivalMarginHours` (negative = arrives after the stockout).
   - Donor selection prefers a feasible donor over an earlier-expiring
     late donor; a late proposal is kept only as a clearly labelled
     late alternative (reason text, Redistribution badge, chatbot
     explanation), never silently presented as timely.
   - Projected impact distinguishes `feasibleTransfers` from
     `lateTransfers`.
   - Shipped data: **23 proposals — 23 feasible, 0 late**; KPIs and
     proposal count unchanged. Synthetic tests cover feasible-donor
     preference and the late-only case.
   - Bundle headroom recovered by removing runtime PropTypes from the
     remaining components (JSDoc types instead); no budget raise.

7. **Statistical demand forecasting** (`src/services/forecast.js`)
   - Holt linear-trend exponential smoothing fit per stock row on its
     simulated 30-day history; forecast demand/day, trend, and measured
     last-7-days holdout MAE vs naive-mean baseline on stockout and
     procurement rows, in explanations and chatbot answers.
   - Measured across 81 lines: mean holdout MAE **0.403** vs naive
     **0.432**. Classical statistical model — not deep learning, and
     days-to-stockout/KPIs are unchanged.

8. **Lint/advisory cleanup**
   - Lint warnings **28 → 0** (0 errors) by extracting subcomponents
     and helpers; no rule disabling. Bundle trimmed to **126.3 KB gzip**
     (shared UI primitives, vendor chunking, dead code/`prop-types` removed).
   - `glob` overridden to `^14.0.6` (installed 14.0.9), resolving the
     workbox transitive advisories; PWA build verified.

## Verification results (exact, measured locally 2026-12-09)

- `npm run verify`: **passed** — engine check ALL CHECKS PASSED
  (81 stockout rows, 26 expiry rows, 23 proposals, 50 procurement rows,
  58 audit entries), **258/258 tests, 18 files** (backend tests
  included), lint **0 errors / 0 warnings**, typecheck passed,
  production build passed, bundle budget passed.
- `npm run test:coverage`: **passed** — statements **95.62%**,
  branches **81.89%**, functions **94.26%**, lines **97.08%**.
- `npm run benchmark`: `analyseAll` 81 records **5.627 ms/run**
  (100 runs); 8,100 replicated records **711.678 ms/run** (5 runs).
- Bundle: **126.3 KB gzip total** (budget 128 KB), largest chunk
  **66.6 KB gzip** (budget 85 KB).

## Medicine X scenario (end to end)

Facility A: 5 units, 4.0 days cover, CRITICAL, below reorder point.
TRF-004 proposes 21 units from Facility B (37 km, about 0.9 h transport,
FEASIBLE, arriving about 95.1 h before the stockout); approving it moves
A 5→26 (20.8 days, LOW) and B 100→79, critical count 15→14, and a
duplicate approval is blocked.

## E2E and CI status (honest)

- Playwright **executed locally 2026-12-09: 18/18 passed** (Chromium
  headless shell; production preview build), including real-browser axe
  WCAG A/AA audits with color-contrast on all 11 pages — 0 violations
  (gradient backgrounds report axe "incomplete", not violations).
- `.github/workflows/ci.yml` exists locally but is **not in the GitHub
  repository tree** (the integration cannot write workflow files).
  GitHub reports **zero workflow runs**; **CI is not active** until the
  owner adds the file via the web UI or a normal git push.

## Remaining defects and limitations

- 4 PWA icon PNGs exist locally but are not on GitHub (binary push
  blocked); owner upload to `public/icons/` still pending, so PWA
  installability is incomplete. No real-phone PWA test yet.
- Backend is local-only: not deployed, no TLS, managed identity
  provider, hosted database/backups, or penetration testing. Demo seed
  passwords must be replaced via env vars for shared use.
- Lint: 0 errors / 0 warnings.
- `glob` advisories resolved via override to 14.0.9 (see SECURITY.md).
- Frontend audit chain is tamper-evident, not tamper-proof; demo state
  resets on refresh. Backend audit events persist in SQLite.
- Bundle headroom is about 1.7 KB gzip; new features need offsetting
  trims or a deliberate, documented budget raise.

## Owner-only steps (exact, one session)

1. **CI**: signed in as the repo owner, GitHub → Add file → Create new
   file → name `.github/workflows/ci.yml` → paste the prepared workflow
   → commit to `main`. First run executes quality + Playwright jobs.
2. **Backend deploy**: Render → New → Blueprint → this repo
   (`render.yaml`); set `ADMIN_PASSWORD`, `OPERATOR_PASSWORD`,
   `VIEWER_PASSWORD`, `CORS_ORIGIN` (exact frontend origin); then set
   `VITE_API_URL` on Vercel to the Render URL, add that origin to CSP
   `connect-src` in `index.html`/`vercel.json`/`netlify.toml`, redeploy.
3. **PWA icons**: GitHub → `public/icons` upload page → drag the 4 PNGs
   from the prepared package → commit to `main`.
