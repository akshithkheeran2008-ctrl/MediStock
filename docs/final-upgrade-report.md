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
   The frontend demo does not call the backend yet.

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

6. **Transport feasibility classification** (latest change)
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

## Verification results (exact, measured locally 2026-12-09)

- `npm run verify`: **passed** — engine check ALL CHECKS PASSED
  (81 stockout rows, 26 expiry rows, 23 proposals, 50 procurement rows,
  58 audit entries), **175/175 tests, 14 files** (backend tests
  included), lint **0 errors / 28 warnings**, typecheck passed,
  production build passed, bundle budget passed.
- `npm run test:coverage`: **passed** — statements **86.33%**,
  branches **73.61%**, functions **84.15%**, lines **87.83%**.
- `npm run benchmark`: `analyseAll` 81 records **6.434 ms/run**
  (100 runs); 8,100 replicated records **738.259 ms/run** (5 runs).
- Bundle: **127.6 KB gzip total** (budget 128 KB), largest chunk
  **65.7 KB gzip** (budget 85 KB).

## Medicine X scenario (end to end)

Facility A: 5 units, 4.0 days cover, CRITICAL, below reorder point.
TRF-004 proposes 21 units from Facility B (37 km, about 0.9 h transport,
FEASIBLE, arriving about 95.1 h before the stockout); approving it moves
A 5→26 (20.8 days, LOW) and B 100→79, critical count 15→14, and a
duplicate approval is blocked.

## E2E and CI status (honest)

- Playwright specs exist (7 tests, 2 files) but **were not executed
  locally** — no Chromium is available in this environment and the
  download fails. No Playwright pass is claimed. Live-site browser
  scenarios (boot, approve/deny, simulation, network, pagination,
  search, chatbot) were executed against the deployed demo separately.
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
- Lint warnings: 28 (0 errors) — long page components and complexity.
- `glob@11.1.0` transitive build-time advisories remain (via workbox;
  see SECURITY.md).
- Frontend audit chain is tamper-evident, not tamper-proof; demo state
  resets on refresh. Backend audit events persist in SQLite.
- Bundle headroom is about 0.4 KB gzip; new features need offsetting
  trims or a deliberate, documented budget raise.
