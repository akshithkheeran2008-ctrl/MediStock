# MediStock — Security Notes

> Read this before treating MediStock as a production system. It is a
> **demonstration** whose public frontend runs in the browser on simulated
> data, with a real but **undeployed** local backend in `backend/`. It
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
- **No secrets in the frontend.** The frontend contains no API keys or
  tokens. The local backend reads `SESSION_SECRET` and seed passwords from
  the environment (documented demo defaults for local use only, stored only
  as scrypt hashes in SQLite).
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

- **Frontend demo has no authentication.** Anyone who opens the public app
  can approve or deny transfers in demo state. The local backend does have
  login, signed sessions, and server-side RBAC (admin/operator/viewer),
  but it is not deployed; the frontend calls it only when built with
  `VITE_API_URL` set (graceful local fallback otherwise).
- **Backend is local only.** It has login rate limiting and server-side
  validation, but no TLS, managed identity provider, hosted database,
  backups, or penetration testing. Demo seed passwords must be replaced
  via environment variables before any shared deployment.
- **Frontend persistence:** demo state lives in memory; a refresh resets
  it. Backend inventory/transfers/audit persist in local SQLite.
- **No real data.** All facilities, medicines, stock, consumption and expiry
  figures are simulated. No patient data, no real inventory, no real money.

## Dependencies (audited 2026-12-07)

- `npm audit` is blocked in this environment (registry returns 403
  `policy_denied` on the audit endpoint). The audit was done instead via the
  OSV API over all 596 unique name@version pairs in `package-lock.json`,
  cross-checked against the GitHub Advisory Database and NVD.
- **Resolved 2026-12-09:** `glob@11.1.0` (transitive, `vite-plugin-pwa` →
  `workbox-build`) had two Medium build-time advisories
  (GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g). `package.json` now overrides
  `glob` to `^14.0.6` (installed 14.0.9); production/PWA build verified
  with the override. All other packages returned zero vulnerabilities.
- A Vite advisory (GHSA-qppr-rxr4-jjq2, dev-server `server.fs.allow`
  bypass) affects only `vite 8.4.0-beta.1`; this project runs stable `8.4.1`
  and does not apply.

Backend-ready contracts exist in `src/backend/contracts.js`, and a real
local backend implementation lives in `backend/` (auth, RBAC, SQLite
persistence, atomic transfer execution, hash-chained audit, logout with
server-side token revocation). It is not deployed; the public demo stays
simulated unless built with `VITE_API_URL`. When that points to a
cross-origin backend, add that exact origin (never `*`) to CSP
`connect-src` in all three of `index.html`, `vercel.json`, and
`netlify.toml`, and list the exact frontend origin in the backend's
`CORS_ORIGIN`. See `docs/production-readiness.md`.

## If you deploy this beyond a demo

Do not connect it to real inventory without, at minimum: deploying the
backend behind TLS with a managed identity provider, hosted persistent
storage with backups, real secret management, observability, and
penetration/clinical review. The local backend is a starting point, not a
production deployment.
