/**
 * @file contracts.js
 * Backend-ready contracts for a future production MediStock service.
 *
 * IMPORTANT: nothing in this module is wired into the demo. The demo has
 * no backend, no authentication, no RBAC enforcement and no persistence.
 * These are tested design contracts (env validation, permission matrix,
 * repository/transaction interfaces) so a real backend can be built
 * against them without changing the demo's behaviour or claims.
 */

/** Roles a production deployment would authenticate server-side. */
export const ROLES = Object.freeze([
  'admin',
  'pharmacist',
  'facility_operator',
  'auditor',
  'viewer'
]);

/**
 * Permission matrix design. A production server must enforce this on every
 * request; the demo does not enforce it (anyone opening the demo can click
 * Approve/Deny on simulated data).
 */
export const PERMISSIONS = Object.freeze({
  admin: Object.freeze([
    'inventory:read',
    'inventory:write',
    'transfer:approve',
    'transfer:deny',
    'procurement:create',
    'audit:read',
    'users:manage'
  ]),
  pharmacist: Object.freeze([
    'inventory:read',
    'transfer:approve',
    'transfer:deny',
    'procurement:create',
    'audit:read'
  ]),
  facility_operator: Object.freeze(['inventory:read', 'inventory:write', 'audit:read']),
  auditor: Object.freeze(['inventory:read', 'audit:read']),
  viewer: Object.freeze(['inventory:read'])
});

/**
 * Check the designed permission matrix. This is a pure contract helper for
 * a future server/UI; it is not an authorization boundary in the demo.
 * @param {string} role
 * @param {string} permission
 * @returns {boolean}
 */
export function hasPermission(role, permission) {
  const granted = PERMISSIONS[/** @type {keyof typeof PERMISSIONS} */ (role)];
  return Array.isArray(granted) && granted.includes(permission);
}

const REQUIRED_ENV = ['DATABASE_URL', 'AUTH_ISSUER', 'AUTH_AUDIENCE', 'SESSION_SECRET'];

/**
 * @param {Record<string, string | undefined>} env
 * @returns {string | null}
 */
function requiredEnvError(env) {
  for (const key of REQUIRED_ENV) {
    if (typeof env[key] !== 'string' || env[key].trim().length === 0) {
      return `Missing required environment variable: ${key}`;
    }
  }
  return null;
}

/**
 * @param {Record<string, string | undefined>} env
 * @returns {string | null}
 */
function sessionSecretError(env) {
  return (env.SESSION_SECRET ?? '').length < 32
    ? 'SESSION_SECRET must be at least 32 characters.'
    : null;
}

/**
 * @param {Record<string, string | undefined>} env
 * @returns {{ databaseUrl: URL, authIssuer: URL } | null}
 */
function parseEnvUrls(env) {
  try {
    return {
      databaseUrl: new URL(env.DATABASE_URL ?? ''),
      authIssuer: new URL(env.AUTH_ISSUER ?? '')
    };
  } catch {
    return null;
  }
}

/**
 * @param {{ databaseUrl: URL, authIssuer: URL }} urls
 * @returns {string | null}
 */
function envUrlProtocolError(urls) {
  if (!['postgres:', 'postgresql:'].includes(urls.databaseUrl.protocol)) {
    return 'DATABASE_URL must use postgres:// or postgresql://.';
  }
  if (urls.authIssuer.protocol !== 'https:') {
    return 'AUTH_ISSUER must use https://.';
  }
  return null;
}

/**
 * @param {Record<string, string | undefined>} env
 * @returns {number}
 */
function envPort(env) {
  return env.PORT === undefined ? 8080 : Number(env.PORT);
}

/**
 * @param {number} port
 * @returns {string | null}
 */
function envPortError(port) {
  return !Number.isInteger(port) || port < 1 || port > 65535
    ? 'PORT must be an integer between 1 and 65535.'
    : null;
}

/**
 * @param {Record<string, string | undefined>} env
 * @param {number} port
 * @returns {{ ok: true, value: { databaseUrl: string, authIssuer: string, authAudience: string, port: number } }}
 */
function envSuccess(env, port) {
  return {
    ok: true,
    value: {
      databaseUrl: env.DATABASE_URL ?? '',
      authIssuer: env.AUTH_ISSUER ?? '',
      authAudience: env.AUTH_AUDIENCE ?? '',
      port
    }
  };
}

/**
 * Validate production environment configuration. Secrets are only checked
 * for presence/length and are never returned or logged.
 * @param {Record<string, string | undefined>} env
 * @returns {{ ok: true, value: { databaseUrl: string, authIssuer: string, authAudience: string, port: number } } | { ok: false, error: string }}
 */
export function validateProductionEnv(env) {
  if (!env || typeof env !== 'object') {
    return { ok: false, error: 'Environment object is required.' };
  }
  const requiredError = requiredEnvError(env);
  if (requiredError) return { ok: false, error: requiredError };
  const secretError = sessionSecretError(env);
  if (secretError) return { ok: false, error: secretError };
  const urls = parseEnvUrls(env);
  if (!urls) {
    return { ok: false, error: 'DATABASE_URL and AUTH_ISSUER must be valid URLs.' };
  }
  const protocolError = envUrlProtocolError(urls);
  if (protocolError) return { ok: false, error: protocolError };
  const port = envPort(env);
  const portError = envPortError(port);
  if (portError) return { ok: false, error: portError };
  return envSuccess(env, port);
}

/**
 * Repository interface a production backend must implement with a real
 * database. Transaction methods must run in one DB transaction with row
 * locks / serializable isolation so concurrent approvals cannot oversell
 * donor stock; audit append must commit in the same transaction.
 * @typedef {object} InventoryRepository
 * @property {(facilityId: string, medicineId: string) => Promise<import('../services/types.js').StockRecord | null>} getStock
 * @property {(proposalId: string) => Promise<import('../services/types.js').ProposalRow | null>} getProposal
 * @property {(input: { proposalId: string, actorId: string, idempotencyKey: string }) => Promise<{ executed: boolean, duplicate: boolean }>} executeTransferAtomically
 * @property {(event: { actorId: string, action: string, target: string }) => Promise<void>} appendAuditEvent
 */

/** Design notes exported for documentation/tests; not runtime behaviour. */
export const PRODUCTION_DESIGN = Object.freeze({
  authentication: 'OIDC/JWT verified server-side; demo has none',
  authorization: 'RBAC permission matrix enforced server-side; demo does not enforce it',
  persistence: 'PostgreSQL inventory + batch tables; demo state is in-memory simulated data',
  transactions:
    'Serializable DB transaction + idempotency key per proposal; demo uses the pure atomic transaction engine on a clone',
  audit:
    'Append-only audit table committed with the transaction; demo hash chain is tamper-evident only',
  validation: 'Server-side schema validation mirroring src/security/validators.js bounds'
});
