/**
 * Backend environment validation. Secrets are checked for presence/length
 * only and are never logged or returned to clients.
 */
const DEV_SECRET = 'medistock-dev-only-secret-change-me-please';

const DEMO_PASSWORDS = ['admin-demo-password', 'operator-demo-password', 'viewer-demo-password'];

function parseCorsOrigins(raw) {
  return (raw ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

function isValidCorsOrigin(origin) {
  // Exact origins only: a wildcard, path, query, fragment or embedded
  // credentials would never match a real Origin header (or would be unsafe),
  // so reject them at startup instead of silently never matching.
  try {
    const url = new URL(origin);
    return (
      (url.protocol === 'https:' || url.protocol === 'http:') &&
      !url.username &&
      !url.password &&
      url.origin === origin
    );
  } catch {
    return false;
  }
}

function collectEnvErrors(env, port, sessionSecret, dbPath) {
  const errors = [];
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push('PORT must be an integer between 1 and 65535');
  }
  if (sessionSecret.length > 0 && sessionSecret.length < 32) {
    errors.push('SESSION_SECRET must be at least 32 characters when set');
  }
  const devDefaultsAllowed = env.MEDISTOCK_ALLOW_DEV_DEFAULTS === '1' || env.NODE_ENV === 'test';
  if (!devDefaultsAllowed && sessionSecret.length === 0) {
    errors.push(
      'SESSION_SECRET is required (set MEDISTOCK_ALLOW_DEV_DEFAULTS=1 only for local demo)'
    );
  }
  if (dbPath.trim() === '') errors.push('DB_PATH must be a non-empty path');
  const corsError = corsOriginError(env);
  if (corsError) errors.push(corsError);
  const seedError = seedPasswordError(env, devDefaultsAllowed);
  if (seedError) errors.push(seedError);
  return errors;
}

function corsOriginError(env) {
  if (!parseCorsOrigins(env.CORS_ORIGIN).some((origin) => !isValidCorsOrigin(origin))) return null;
  return 'CORS_ORIGIN must be a comma-separated list of exact http(s) origins (no wildcard, path or trailing slash)';
}

function seedPasswordError(env, devDefaultsAllowed) {
  if (devDefaultsAllowed) return null;
  const seed = [env.ADMIN_PASSWORD, env.OPERATOR_PASSWORD, env.VIEWER_PASSWORD];
  if (!seed.some((value) => !value || DEMO_PASSWORDS.includes(value))) return null;
  return 'ADMIN_PASSWORD, OPERATOR_PASSWORD and VIEWER_PASSWORD must be set to non-demo values (or MEDISTOCK_ALLOW_DEV_DEFAULTS=1 for local demo)';
}

/** @param {Record<string, string | undefined>} [env] @returns {{ port: number, dbPath: string, isProduction: boolean, sessionSecret: string, usingDevSecret: boolean, corsOrigins: string[], seedPasswords: { admin: string, operator: string, viewer: string } }} */
export function validateBackendEnv(env = process.env) {
  const isProduction = env.NODE_ENV === 'production';
  const port = env.PORT === undefined ? 8787 : Number(env.PORT);
  const sessionSecret = env.SESSION_SECRET ?? '';
  const dbPath = env.DB_PATH ?? 'backend/medistock.sqlite';
  const errors = collectEnvErrors(env, port, sessionSecret, dbPath);
  if (errors.length > 0) {
    throw new Error(`Invalid backend environment: ${errors.join('; ')}`);
  }
  return {
    port,
    dbPath,
    isProduction,
    sessionSecret: sessionSecret || DEV_SECRET,
    usingDevSecret: !sessionSecret,
    corsOrigins: parseCorsOrigins(env.CORS_ORIGIN),
    seedPasswords: {
      admin: env.ADMIN_PASSWORD ?? 'admin-demo-password',
      operator: env.OPERATOR_PASSWORD ?? 'operator-demo-password',
      viewer: env.VIEWER_PASSWORD ?? 'viewer-demo-password'
    }
  };
}
