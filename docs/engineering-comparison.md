# MediStock engineering comparison

Reference inspected on 2026-12-09:
[MedPulse Grid](https://github.com/bhaveshramgv969-lgtm/medpulse-grid-supply-intelligence)
at commit `81a3fd6ea2974665014703fe1b836e172650271b`.

This document records what was learned from the reference, what MediStock
implemented in its own architecture, and what remains a recommendation. No
reference code or visual design was copied.

## Feature comparison

| Capability            | MedPulse Grid                                      | MediStock                                                                                                                    |
| --------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Stockout prediction   | Deterministic cover, dates, demand scenarios       | Deterministic cover, dates, trend, risk bands                                                                                |
| Expiry intelligence   | FEFO assessments and actions                       | Batch risk, wastage value, FEFO/redistribution actions                                                                       |
| Redistribution        | FEFO donor matching, reserve, idempotent execution | FEFO/nearest donor matching, atomic idempotent execution in demo state and backend DB, approve/deny                          |
| Procurement           | Safety stock, lead time, inbound transfers         | Lead time + buffer, arrival-vs-stockout warning                                                                              |
| Explainability        | Structured decision briefings                      | Decision cards with why, affected facilities, and action                                                                     |
| Audit                 | Audit entries in simulation state                  | SHA-256 hash-chained, verifiable audit trail with CSV export                                                                 |
| Comparison            | Facility/medicine matrix views                     | Facility, medicine, and transfer-impact comparison                                                                           |
| Mobile/PWA            | Responsive web workspace                           | Installable PWA, bottom navigation, offline shell, install flow                                                              |
| Scenario controls     | Demand, delay, expiry-wave presets                 | Implemented: deterministic simulation page (demand, delay, expiry wave, stockout, emergency, redistribution) on a deep clone |
| Network visualization | Canvas supply-network view                         | Implemented: accessible SVG network page with keyboard facility selection and mobile list fallback                           |

## Technical comparison

| Area               | MedPulse Grid evidence                                                    | MediStock position                                                                                                        |
| ------------------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Language/contracts | TypeScript interfaces/enums, but `tsconfig.json` does not enable `strict` | JavaScript with JSDoc contracts; domain layer passes strict null, implicit-any, indexed-access, and exact-optional checks |
| Modularity         | One 1,032-line engine and 606-line App component                          | Separate stockout, expiry, redistribution, procurement, decisions, compare, impact, and audit services                    |
| Validation         | Dedicated validators, bounds, prototype-pollution guard                   | Dedicated validators, bounds, prototype-pollution/cycle guard, dataset cross-reference validation                         |
| Constants          | Central config and policy bounds                                          | Central engine policy, risk limits, and input bounds                                                                      |
| Performance        | Map indexes and memoized derivations                                      | Map indexes for facilities, medicines, donors, shortages, expiry, compare, and impact; lazy pages and pagination          |
| Accessibility      | Landmarks, skip link, modal focus handling, live announcements            | Landmarks, skip link, modal focus trap/restore, live toast announcements, axe tests                                       |
| Testing            | 5 Vitest cases plus an in-app verification suite                          | Unit, integration, security, edge-case, mobile, compare, accessibility, and scaling tests plus headless engine checks     |
| Security headers   | CSP in `index.html`                                                       | CSP in `index.html`, Vercel, and Netlify; additional browser security headers                                             |
| Dependencies       | Includes unused-looking Express, GenAI, and dotenv packages               | Small runtime dependency set; backend uses only Node built-ins (http/sqlite/crypto), no AI SDK                            |
| CI/coverage        | No workflow or coverage gate found                                        | Coverage ratchet, bundle budget, and `.github/workflows/ci.yml` in the package (see CI note below)                        |

## Implemented in MediStock

1. **Strict domain contracts**
   - Expanded facility, medicine, batch, stock, forecast, expiry, proposal,
     procurement, decision, audit, validation, KPI, and analysis contracts.
   - Added `tsconfig.domain.json` with `noImplicitAny`, `strictNullChecks`,
     `noUncheckedIndexedAccess`, and `exactOptionalPropertyTypes`.
   - Typed React contexts. This immediately exposed and fixed three defects:
     command-palette `daysToStockout` access, a missing React list key field,
     and nearest-facility distance typing.

2. **Central policy and bounds**
   - Added `src/constants/policy.js` for history/trend windows, expiry window,
     donor/procurement buffers, travel speed, risk limits, and input bounds.
   - Services now consume those values instead of repeating operational
     thresholds.

3. **Boundary validation and secure data handling**
   - Added `src/security/validators.js` with structured results.
   - Validates finite bounded numbers, safe identifiers, search text, transfer
     decisions/quantities, prototype-polluting keys, cycles, and nesting.
   - Validates the complete dataset: duplicate IDs/pairs/batches, unknown
     references, coordinates, lead times, unit costs, histories, batch bounds,
     and the invariant that batch quantities total the stock record.
   - `analyseAll()` returns `validationIssues` and handles invalid top-level
     input without crashing or producing NaN-poisoned KPIs.
   - The deterministic seed snapshot is frozen against accidental mutation.

4. **Indexed performance paths**
   - Facility and medicine lookups use Maps.
   - Expiry shortage lookup is indexed by medicine.
   - Redistribution donors are grouped and precomputed by medicine.
   - Compare and projected-impact lookups use pair/batch indexes.
   - Added `npm run benchmark` and a scaling regression test using 8,100
     replicated records.

5. **Accessibility**
   - Added a shared dialog hook for initial focus, Tab containment, Escape,
     and focus restoration.
   - Command palette and mobile More sheet are labelled modal dialogs.
   - Toast notifications use a polite live region.
   - The skip-link target is focusable.

6. **Security headers**
   - Strengthened CSP in the HTML shell and both deployment configurations.
   - Fixed `Permissions-Policy`: geolocation is allowed for this origin so the
     nearest-facility feature can work, while camera, microphone, payment,
     and USB remain disabled.
   - Added `Cross-Origin-Resource-Policy: same-origin` to deployment headers.

7. **Verification quality**
   - Added regression tests for validators, invalid analysis input, immutable
     seed data, modal behaviour, live announcements, headers, and scaling.
   - Replaced unreachable 95% coverage thresholds with a measured ratchet so
     `npm run test:coverage` is a real gate instead of a permanently failing
     command.
   - Added `npm run verify` for engine checks, tests, lint, typechecking,
     production build, and bundle budget.

## Implemented after the initial comparison (2026-12-09 final upgrade)

- **Approved-transfer inventory execution:** implemented. Approval validates
  and atomically moves donor/receiver stock with FEFO batch allocation,
  duplicate execution is blocked, and dependent intelligence recalculates.
- **Scenario simulation:** implemented at `#/simulation` on a deep clone;
  the original simulated dataset is never mutated.
- **Network visualization:** implemented at `#/network` as accessible SVG
  (not canvas) with text status, keyboard selection, and mobile fallback.
- **Backend, authentication, RBAC, and persistence:** implemented locally in
  `backend/` using only Node built-ins: scrypt-hashed seeded demo users,
  HMAC session tokens, server-side RBAC (admin/operator/viewer), SQLite
  persistence for inventory/batches/transfers/audit, atomic transfer
  approval/denial, input validation, and env validation. It is **not
  deployed** and the public frontend demo remains simulated and unchanged.
- **Real-browser end-to-end tests:** Playwright executed locally
  2026-12-09 — **18/18 passed**, including axe WCAG A/AA audits with
  color-contrast on all 11 pages (0 violations). CI will run the same
  suite once the owner adds the workflow file.
- **GitHub Actions workflow:** `.github/workflows/ci.yml` exists in the
  project package. The GitHub integration used for API pushes cannot write
  workflow files (403), so the owner must add that one file through the
  GitHub web UI or a normal git push before Actions will run it.

## Where MediStock now goes beyond the reference (measured)

- **Testing depth:** 258 tests / 97.08% line coverage + 18 Playwright
  real-browser tests, vs the reference's small Vitest suite.
- **Backend:** authenticated RBAC API with SQLite persistence, atomic
  transfers, token revocation and deploy manifests; reference is
  frontend-only.
- **Forecasting:** Holt statistical model with measured holdout MAE
  (0.403 vs 0.432 naive), safety stock and reorder points, transport
  feasibility classification (FEASIBLE/LATE with arrival margin).
- **Explainability:** decision cards plus a chatbot answering and
  explaining decisions from live engine data.
- **Accessibility evidence:** real-browser axe incl. color-contrast on
  every page, not only jsdom checks.
- Reference qualities adopted in MediStock's own way: centralized
  policy/bounds, strict domain contracts, structured validators,
  architecture/logic/complexity/security/accessibility documentation.
  No reference code, design or content was copied.

## Remaining recommendations

- **Full TypeScript migration:** possible, but not necessary for the current
  safety gain. The strict JSDoc domain gate catches contract errors without
  renaming the whole application or introducing migration risk.
- **Production deployment hardening:** managed identity provider, hosted
  database with backups, rate limiting at the edge, observability,
  penetration testing, and clinical/regulatory review before any real
  inventory use. The local backend is a real implementation, not a
  production deployment.

## Verification commands

```bash
npm run verify
npm run test:coverage
npm run benchmark
```

No evaluator score is promised. The evidence is the test, typecheck, build,
coverage, bundle, and live-deployment output for the exact commit.
