# MediStock Production Readiness — Backend Implemented Locally, Not Deployed

> **Honest status:** The public MediStock frontend remains a browser demo on
> **simulated data**. A real backend now exists in `backend/` and runs
> locally with authentication, RBAC, and persistent SQLite storage, seeded
> from the same simulated dataset. It is **not deployed**, holds no real
> healthcare data, and must not be treated as a production pharmacy control
> without the hardening listed below.

## What is implemented (`backend/`, Node built-ins only)

- **Server:** `node:http` JSON API, no framework dependency.
  `npm run backend` (default port 8787).
- **Authentication:** `POST /api/auth/login`. Seeded demo users `admin`,
  `operator`, and `viewer` are created on first boot; passwords come from
  `ADMIN_PASSWORD` / `OPERATOR_PASSWORD` / `VIEWER_PASSWORD` env vars
  (demo defaults exist only behind `MEDISTOCK_ALLOW_DEV_DEFAULTS=1` for
  local use; startup fails closed otherwise), stored only as scrypt hashes
  with per-user salts. Sessions are HMAC-SHA256 signed tokens with 1-hour
  expiry and per-session `jti`; logout revokes the token server-side
  (persisted denylist). Signature and password comparisons are
  constant-time.
- **RBAC (enforced server-side):** admin and operator may read and
  approve/deny transfers; viewer is read-only. Unauthenticated requests get
  401, forbidden mutations get 403.
- **Persistent database:** SQLite (`node:sqlite`) at `DB_PATH`
  (default `backend/medistock.sqlite`, gitignored). Tables: `users`,
  `stock`, `batches`, `transfers`, `audit_events`, `meta`. Seeded once from
  the deterministic simulated dataset (81 stock rows, 23 transfer
  proposals); data survives restart, proven by tests that close and reopen
  the database.
- **APIs:** `GET /api/health`, `POST /api/auth/login`,
  `POST /api/auth/logout`, `GET /api/inventory`, `GET /api/transfers`,
  `POST /api/transfers/:id/approve`, `POST /api/transfers/:id/deny`,
  `GET /api/audit`.
- **Atomic transfer execution:** approval runs in a SQLite
  `BEGIN IMMEDIATE` transaction: proposal status, donor stock, and batch
  totals are re-validated server-side; FEFO batch allocation preserves
  expiry with unique receiver batch ids; duplicate execution returns 409;
  negative inventory is prevented by validation and DB check constraints;
  the hash-chained audit event is committed in the same transaction.
- **Validation and hardening:** JSON body size limit (16 KB) and
  content-type enforcement, URI length limit, transfer-id and login input
  validation, generic login errors, login rate limiting (20/min/IP),
  exact-origin CORS allowlist (wildcard rejected at startup), security
  headers, generic `500` responses that never expose stack/SQL/database
  detail, and fail-closed env validation (`SESSION_SECRET` ≥32 chars and
  non-demo seed passwords required unless
  `MEDISTOCK_ALLOW_DEV_DEFAULTS=1` local-demo mode is explicitly set).

## Demo mode vs backend

| Area               | Public frontend demo                         | Local backend (`backend/`)                  |
| ------------------ | -------------------------------------------- | ------------------------------------------- |
| Data               | Deterministic simulated inventory in browser | Same simulated seed, persisted in SQLite    |
| Authentication     | None                                         | Login with hashed passwords + signed tokens |
| Authorization      | None enforced                                | Server-side RBAC on every route             |
| Transfer execution | Atomic engine on cloned in-memory state      | Atomic SQLite transaction + audit commit    |
| Persistence        | Refresh resets                               | Survives restart                            |
| Deployment         | Live on Vercel                               | **Not deployed**; local only                |

The public frontend uses simulated data and does not call the backend:
the optional client in `src/services/api.js` is inert unless the frontend
is built with `VITE_API_URL` set (and that origin added to CSP
`connect-src`), in which case it falls back to local simulated state on
failure; there is no login UI yet. `src/backend/contracts.js` remains the
tested design contract (roles/permissions/env/repository interface).
GitHub Actions CI is likewise inactive until the owner adds
`.github/workflows/ci.yml` via the web UI, and the 4 PWA icon PNGs still
need owner upload to `public/icons/`.

## Tests

`tests/backend.test.js` + `tests/security-audit.test.js` (also included
in `npm test`): login success/failure, 401 unauthenticated, viewer 403 on
approve and deny, tampered/expired/revoked tokens, CORS allowlist and
unauthorized origins, login rate limiting (429), malformed/oversized/
wrong-content-type requests, env-validation failure without
`SESSION_SECRET`, atomic approve (TRF-004: Facility A Medicine X 5→26,
Facility B 100→79, FEFO batch preserved), duplicate approve blocked with
409, transaction rollback with generic non-leaking 500 on a forced
mid-transaction failure, deny, audit persistence, and persistence across
database close/reopen. Full suite: 263 tests, 97.13% line coverage.
ESLint passes with 0 errors and 0 warnings, with no `eslint-disable`
comments in the codebase.

## Remaining production work

Managed identity provider (OIDC), hosted database with backups and
migrations, TLS termination, edge rate limiting, observability/alerting,
secret management, penetration testing, data-protection review, and
clinical/regulatory approval are all still required before any real
inventory or patient-adjacent use. Demo seed passwords must be replaced via
environment variables for any shared deployment.
