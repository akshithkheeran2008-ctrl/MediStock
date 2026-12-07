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
  proves *tampering*, it does not prevent it. There is no server to anchor
  trust to.
- **Input sanitization.** All free-text inputs (stockout search, audit search,
  command-palette search) pass through `sanitizeInput` (`src/utils/sanitize.js`):
  HTML tags and `<script>`/`<style>` blocks are stripped, `javascript:`/`data:`
  URIs and `on*=` handlers are removed, input is truncated. React also escapes
  rendered values. There is no server endpoint to inject into.
- **No secrets in the frontend.** The codebase contains no API keys, tokens,
  passwords or credentials (verified by scan). There is no backend to hold
  secrets for, and none are needed: the app uses no external API at all.
- **Decision validation.** `decideProposal` accepts only `'approve'` /
  `'deny'`; any other value is ignored with no state change and no audit
  entry. A proposal can only be decided once (PENDING only).
- **Engine input validation.** `validateStock()` (`src/services/core.js`)
  flags empty histories, negative stock/consumption, unknown facilities or
  medicines, duplicate records and bad batches. The engine clamps bad numbers
  (negative stock → 0, negative batch qty → 0) instead of producing nonsense.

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

## If you deploy this beyond a demo

Do not connect it to real inventory without adding, at minimum: a server
with authenticated sessions, role-based authorization on every mutation,
server-side validation of all inputs, persistent tamper-proof audit storage,
and a real secret-management story. None of that is in this repository.
