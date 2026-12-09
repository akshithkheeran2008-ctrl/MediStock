# MediStock — Security Notes

> Read this before treating MediStock as a production system. It is a
> **demonstration** that runs entirely in the browser on simulated data. It
> has real, verifiable protections for a demo — and clearly documented limits.

## What is protected

- **Audit-log integrity (tamper-evident, not tamper-proof).** Every engine
  decision and every human Approve/Deny is written to a hash-chained log:
  `hash = SHA-256(prevHash + entry fields)`, using a local FIPS 180-4
  implementation. "Verify Chain" recomputes every hash; a mutated entry is
  detected (see `src/services/audit.js`, `src/utils/crypto.js`). Anyone with
  access to the browser can rewrite the whole log from scratch, so the chain
  proves _tampering_, it does not prevent it. There is no server to anchor
  trust to.
- **Input validation and sanitization.** Search inputs pass through the
  structured validator in `src/security/validators.js`, which removes control
  characters, strips HTML/script/style content, neutralizes dangerous URI
  schemes and event handlers, and enforces a length bound. React also escapes
  rendered values. There is no server endpoint to inject into.
- **Dataset validation.** The complete inventory dataset is checked for
  prototype-polluting keys, cycles, duplicate facility/medicine/batch IDs,
  unknown references, invalid coordinates, non-finite or out-of-bound numbers,
  invalid consumption histories, and batch totals that do not match stock.
  `analyseAll()` reports these as `validationIssues` instead of silently
  accepting malformed records.
- **Browser security headers.** The HTML shell, Vercel configuration, and
  Netlify configuration ship a restrictive Content Security Policy. Deployment
  headers also deny framing, disable unused device permissions, and allow
  geolocation only for this origin so nearest-facility sorting can work.
- **No secrets in the frontend.** The codebase contains no API keys, tokens,
  passwords or credentials (verified by scan). There is no backend to hold
  secrets for, and none are needed: the app uses no external API at all.
- **Decision validation.** `decideProposal` accepts only `'approve'` /
  `'deny'`; any other value is ignored with no state change and no audit
  entry. A proposal can only be decided once (PENDING only).
- **Atomic simulated transfer execution.** Approval validates proposal,
  status, quantity, donor stock and batch totals before moving stock on a
  cloned inventory (FEFO, expiry preserved, unique receiver batch ids).
  Duplicate execution and negative inventory are blocked; failures leave
  inventory unchanged. This protects demo-state integrity only — it is not
  a server transaction.
- **Defensive engine arithmetic.** Invalid stock/consumption values are
  clamped or ignored at calculation boundaries so NaN and Infinity do not
  poison forecasts, dates, or KPIs. The deterministic seed snapshot is frozen
  against accidental runtime mutation.

## What does NOT exist (honest limits)

- **No authentication.** There is no login, no session, no user identity.
  The "District Pharmacist (Authorised)" label is a demo role, not an
  authenticated principal. Anyone who opens the app can approve or deny
  transfers.
- **No role-based access control.** There is no backend to enforce roles.
  Do not claim RBAC for this build.
- **No rate limiting, no server-side validation.** There is no server.
- **No persistence.** All state lives in memory; a refresh resets proposals
  and the audit log to the seeded simulated data. Nothing is stored in
  localStorage or sent anywhere.
- **No real data.** All facilities, medicines, stock, consumption and expiry
  figures are simulated. No patient data, no real inventory, no real money.

## Dependencies (audited 2026-12-07)

- `npm audit` is blocked in this environment (registry returns 403
  `policy_denied` on the audit endpoint). The audit was done instead via the
  OSV API over all 596 unique name@version pairs in `package-lock.json`,
  cross-checked against the GitHub Advisory Database and NVD.
- **One finding:** `glob@11.1.0` (transitive, `vite-plugin-pwa` →
  `workbox-build`), two Medium advisories (GHSA-3g3m-2fjr-6pw4,
  GHSA-c6wh-w8c3-cv3g — AbortSignal bypass and absolute `ignore` bypass).
  Both are **build-time only**: glob runs inside precache-manifest generation
  at build time, never processes attacker-controlled patterns, and never ships
  in the runtime bundle. No clean upgrade path exists today
  (`workbox-build` latest is still 7.4.1 and requires `glob ^11`; the fix
  needs `glob >= 14.0.6`). Re-check when workbox ships a release depending
  on `glob >= 14`. All other packages returned zero vulnerabilities.
- A Vite advisory (GHSA-qppr-rxr4-jjq2, dev-server `server.fs.allow`
  bypass) affects only `vite 8.4.0-beta.1`; this project runs stable `8.4.1`
  and does not apply.

Backend-ready contracts (env validation, RBAC permission matrix, repository
interface) exist in `src/backend/contracts.js` with tests, and the design is
documented in `docs/production-readiness.md`. They are deliberately **not
wired into demo mode** and provide no authentication or authorization in
this build.

## If you deploy this beyond a demo

Do not connect it to real inventory without adding, at minimum: a server
with authenticated sessions, role-based authorization on every mutation,
server-side validation of all inputs, persistent tamper-proof audit storage,
and a real secret-management story. None of that is in this repository.
