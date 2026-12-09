# MediStock Production Readiness — Design (Not Implemented Backend)

> **Honest status:** MediStock today is a browser-only demo on **simulated
> data**. It has no backend, no authentication, no enforced RBAC, no
> persistent storage and no real healthcare data. This document and
> `src/backend/contracts.js` are a separated, tested design for a future
> production service. Nothing here should be claimed as implemented
> production security.

## Demo mode vs production design

| Area               | Demo today (implemented)                                                                    | Production design (not implemented)                                        |
| ------------------ | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Data               | Deterministic simulated inventory in the browser                                            | PostgreSQL facility/medicine/batch/stock tables                            |
| Authentication     | None; demo role label only                                                                  | OIDC/JWT verified server-side on every request                             |
| Authorization      | None enforced                                                                               | RBAC permission matrix in `src/backend/contracts.js`, enforced server-side |
| Transfer execution | Pure atomic transaction engine on a cloned in-memory inventory; duplicate execution blocked | Serializable DB transaction, row locks, idempotency key per proposal       |
| Validation         | Structured client validators + dataset validation                                           | Same bounds re-validated server-side; client validation is never trusted   |
| Audit              | SHA-256 hash-chained in-memory log, tamper-evident only                                     | Append-only audit table committed in the same DB transaction               |
| Persistence        | Refresh resets to seeded simulated data                                                     | Durable inventory, proposal and audit persistence with backups             |
| Secrets            | None in frontend                                                                            | Server-only secrets via environment/secret manager, validated at boot      |

## Backend-ready contracts

`src/backend/contracts.js` contains, with unit tests:

- `ROLES` and `PERMISSIONS` — admin, pharmacist, facility_operator,
  auditor and viewer permission matrix. Only admin/pharmacist may approve
  or deny transfers in the design; auditor is read-only for inventory/audit.
- `hasPermission(role, permission)` — pure contract helper. It is **not**
  an authorization boundary in the demo.
- `validateProductionEnv(env)` — requires `DATABASE_URL` (postgres),
  `AUTH_ISSUER` (https), `AUTH_AUDIENCE`, and a `SESSION_SECRET` of at
  least 32 characters; validates optional `PORT`. Secrets are checked for
  presence/length only and never returned.
- `InventoryRepository` JSDoc interface — `getStock`, `getProposal`,
  `executeTransferAtomically` (with actor + idempotency key) and
  `appendAuditEvent`. A real implementation must execute the transfer and
  audit append in one transaction so stock, batches, proposal status and
  audit can never diverge.

## Transaction-safe update design

1. Authenticate the actor; authorize `transfer:approve`.
2. Begin a serializable transaction; lock donor and receiver stock rows
   and the proposal row.
3. If the idempotency key/proposal was already executed, return the prior
   result without moving stock again.
4. Re-validate proposal status, quantity, donor stock and batch totals
   server-side (FEFO allocation, expiry preserved, unique receiver batch
   ids — same rules as `src/services/transactions.js`).
5. Update donor/receiver stock and batches, mark the proposal APPROVED,
   append the audit event, commit atomically. Any failure rolls back all
   of it; negative inventory is also prevented by DB check constraints.

## Remaining production work

Real identity provider integration, database schema/migrations, API
server, rate limiting, observability, backup/restore, penetration testing
and clinical/regulatory review are all still required before any real
inventory or patient-adjacent use. None of that is in this repository.
