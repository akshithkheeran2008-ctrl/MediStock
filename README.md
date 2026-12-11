# MediStock — Medicine Supply Intelligence

Prevent essential medicine stockouts **before they happen**. MediStock is an supply intelligence platform that predicts shortages, flags expiring stock, matches
surplus facilities with facilities facing shortages, and plans procurement — using
simulated inventory records, consumption history, expiry data and supply-chain data.

> Demo — simulated data only. No real patients, stock, or orders. Every number
> is computed by a deterministic rules engine plus a Holt statistical
> forecast model fit on simulated records (holdout MAE reported, not claimed).

## Try it live

- **Live demo:** https://medistock-akshith.vercel.app/
- **Stockout Intelligence:** https://medistock-akshith.vercel.app/#/stockouts

## The brief's worked example — live in the app

| Medicine   | Facility A | Facility B | Facility C |
| ---------- | ---------- | ---------- | ---------- |
| Medicine X | 5 units    | 100 units  | 20 units   |
| Medicine Y | 80 units   | 10 units   | 15 units   |
| Medicine Z | 20 units   | 15 units   | 120 units  |

The engine discovers: Facility A runs out of Medicine X in **4 days** (5 units at
1.25/day), Facility B holds sufficient Medicine X, and some of Facility B's stock
may expire before being consumed. A transfer proposal is generated automatically.

## Pages

| Route             | Page                                                                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------------ |
| `/`               | Command Center — KPIs, projected impact of pending transfers, top at-risk medicines, recent audit events     |
| `/stockouts`      | Predictive Stockout Intelligence — every medicine × facility pair with days-to-stockout, trend and risk band |
| `/expiry`         | Expiry Intelligence — batches expiring in 7/14/30 days, wastage value, recommended action                    |
| `/redistribution` | Smart Redistribution — transfer proposals with Approve/Deny (writes to the audit trail)                      |
| `/compare`        | Compare — two facilities side by side, one medicine across all facilities, and before/after transfer impact  |
| `/procurement`    | Procurement Planning — reorder quantities, costs, stockout date vs arrival date                              |
| `/decisions`      | AI Decision Intelligence — explainable cards: why, affected facilities, recommended action                   |
| `/simulation`     | Scenario Simulation — deterministic what-if demand, delay, expiry, stockout, emergency and redistribution    |
| `/network`        | Supply Network — accessible facility nodes, transfer routes, risk status and detail panel                    |
| `/audit`          | Audit Trail — hash-chained decision log with Verify Chain and CSV export                                     |

## How the engine works (deterministic rules + Holt statistical forecast)

- **Days to stockout** = current stock ÷ average daily consumption (mean of the 30-day history).
  Risk bands: CRITICAL ≤ 5 days, HIGH ≤ 10, MEDIUM ≤ 20, LOW otherwise.
- **Expiry risk**: a batch is at risk when the facility cannot consume it before it
  expires; wastage value = at-risk quantity × unit cost.
- **Safety stock** = `z · σ · √leadTime` (z = 1.65, 95% service level, σ = demand
  standard deviation); **reorder point** = lead-time demand + safety stock.
- **Forecast**: Holt linear-trend exponential smoothing fit per stock row on its
  30-day history; measured last-7-days holdout MAE **0.403** vs naive-mean
  **0.432** across 81 lines (classical statistical model, not deep learning).
- **Redistribution**: for each shortage, find facilities holding more than 30 days of
  their own consumption of the same medicine; prefer a donor that can arrive
  before the stockout (transport time from distance), then the earliest-expiring
  surplus batch (FEFO), then the nearest facility. Transfer qty = min(shortage
  need, surplus above the 30-day buffer). Every proposal is labelled
  `FEASIBLE` or `LATE` with arrival-margin hours; late proposals are kept only
  as clearly labelled late alternatives. Shipped data: 23 feasible, 0 late.
- **Procurement**: reorder qty = (lead time + 14 days buffer) × avg daily
  consumption − current stock, only when positive, with safety stock, reorder
  point and arrival-vs-stockout gap on every row.
- **Audit log**: every decision is hashed with SHA-256 chained to the previous entry
  (`hash = sha256(prevHash + entry fields)`). "Verify Chain" recomputes every hash.

## Architecture

- **`src/constants/policy.js`** — centralized risk thresholds, engine policy and
  input bounds; no magic numbers in pages or services.
- **`src/services/`** — pure deterministic engine modules (`stockout`, `expiry`,
  `redistribution`, `procurement`, `decisions`, `forecast`, `transactions`,
  `simulation`, `compare`, `impact`, `chatbot`, `audit`) with strict JSDoc domain
  contracts in `types.js`, checked by TypeScript (`tsconfig.domain.json`).
- **`src/security/validators.js`** — structured boundary validation: bounded
  numbers, safe identifiers, prototype-pollution/cycle guards, full dataset
  cross-reference checks.
- **`src/components/` + `src/pages/`** — accessible neo-glassmorphism UI, lazy
  routes, shared primitives in `components/ui.jsx`, floating MediStock Assistant
  chatbot answering from live engine data.
- **`backend/`** — Node built-ins only: scrypt login, HMAC sessions with
  logout/token revocation, admin/operator/viewer RBAC, SQLite persistence,
  atomic transfers, hash-chained audit. Optional frontend client
  (`src/services/api.js`) activates only when `VITE_API_URL` is set.
- **`tests/` + `e2e/`** — 263 unit/integration tests (97.13% line coverage) and
  18 Playwright real-browser tests including axe WCAG A/AA audits of all
  11 pages with color-contrast. ESLint passes with 0 errors and
  0 warnings, and the codebase contains no `eslint-disable` comments.

## Complexity

- Index construction is `O(F + M + R + B)` with `Map` lookups for facilities,
  medicines, stock pairs and batches; stockout/procurement evaluation is a
  single `O(R · H)` pass over R stock rows and the fixed 30-day history.
- Expiry and redistribution sort batches per medicine (`O(B log B)`) and match
  donors to shortages greedily with feasibility, FEFO and distance ordering.
- Measured: full analysis of 81 records runs in about **5.6 ms**; 8,100
  replicated records in about **712 ms** (`npm run benchmark`).

## Security controls

- Strict CSP (`default-src 'self'`, no `unsafe-inline`, no `eval`, no raw HTML
  injection) in `index.html`, `vercel.json` and `netlify.toml`. When
  `VITE_API_URL` points to a cross-origin backend, add that exact origin
  (never `*`) to `connect-src` in all three files.
- All inputs validated at the boundary; SQL fully parameterized; login rate
  limiting, dummy-hash timing defence, fail-closed production secrets,
  token revocation on logout. See [SECURITY.md](SECURITY.md).

## Accessibility

- Semantic landmarks, skip-to-content link, visible focus, keyboard-operable
  dialogs/menus with Escape and focus return, 44px touch targets, status never
  conveyed by color alone, `aria-live` announcements. Real-browser axe audits
  (WCAG 2.0/2.1 A+AA, including color-contrast) pass on all 11 pages.

## For developers

```bash
npm install          # install
npm run dev          # run locally — http://localhost:5174
npm run build        # production build
npm run check        # headless engine verification (no browser needed)
npm run verify       # checks + tests + lint + strict domain types + build + bundle budget
npm run test:coverage # tests with the measured coverage ratchet
npm run benchmark    # deterministic engine timing diagnostic
npm run backend      # local backend API on http://127.0.0.1:8787
npm run test:backend # backend auth/RBAC/persistence tests
```

State lives in memory: proposals start PENDING. Approving a proposal executes
it through the atomic inventory transaction engine — donor/receiver stock and
FEFO batches actually move in the simulated demo state, duplicate execution is
blocked, and stockout/expiry/redistribution/procurement intelligence
recalculates. Denying moves no stock. Every decision appends a hash-chained
audit entry. Scenario Simulation runs on a deep clone and never mutates the
original simulated dataset. Simulated date is 7 Dec 2026, so expiry and
stockout dates are reproducible.

## Dataset

The full simulated dataset is visible in [`data/`](data/) as
[`medistock-dataset.json`](data/medistock-dataset.json) and
[`medistock-dataset.csv`](data/medistock-dataset.csv) — 6 facilities,
15 medicines, 81 stock rows, 156 batches — exported from the app's source of
truth, `src/data/inventory.js`. See [`data/README.md`](data/README.md).

```bash
npm run test:e2e     # Playwright real-browser tests (install Chromium first)
```

GitHub Actions CI (`.github/workflows/ci.yml`, included in this package)
runs `npm ci`, `npm run verify`, `npm run test:coverage`, and Playwright
Chromium E2E on Node 24. It is **not active on GitHub yet**: the owner must
add that one file via the GitHub web UI or a normal git push because the
API integration cannot write workflow files. The 4 PWA icon PNGs in
`public/icons/` likewise still need owner upload before install prompts
show the final icons.

A real backend is implemented locally in `backend/` (Node built-ins only):
`npm run backend` starts an authenticated, RBAC-enforced JSON API with
persistent SQLite storage seeded from the simulated dataset. Demo logins are `admin` / `operator` / `viewer`; passwords come from
`ADMIN_PASSWORD` / `OPERATOR_PASSWORD` / `VIEWER_PASSWORD` env vars
(local demo defaults exist only behind `MEDISTOCK_ALLOW_DEV_DEFAULTS=1`;
stored only as scrypt hashes, never printed here). The backend is **not deployed**; the
frontend connects to it only when built with `VITE_API_URL` set
(`src/services/api.js`, graceful local fallback), otherwise the public
demo remains simulated and unchanged. `backend/Dockerfile` +
`render.yaml` are ready for one-click deploy with owner env secrets. See
[docs/production-readiness.md](docs/production-readiness.md).

The domain layer uses strict JSDoc contracts checked by TypeScript, centralized
policy/input bounds, structured boundary validation, and indexed engine
lookups. See [the engineering comparison](docs/engineering-comparison.md) for
the reference-project audit, implemented improvements, and remaining
recommendations.

## Honest notes

This is a defensive demo, not a production pharmacy control. It predicts and
recommends inside a sandbox; it is not connected to any real hospital, supplier
or patient record. All facilities, medicines, stock levels and consumption
figures are simulated.
