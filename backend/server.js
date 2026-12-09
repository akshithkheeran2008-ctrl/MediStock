/**
 * @file server.js
 * Optional MediStock backend HTTP API (Node built-ins only). Inert for the
 * default demo: the frontend only calls it when VITE_API_URL is configured.
 * Routes enforce authentication, per-role permissions, body/URL limits,
 * and exact-origin CORS; transfer decisions are atomic in db.js.
 */
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { createSessionToken, verifyPassword, verifySessionToken } from './auth.js';
import { validateBackendEnv } from './config.js';
import {
  BackendError,
  approveTransfer,
  denyTransfer,
  findUser,
  getInventory,
  isTokenRevoked,
  listAudit,
  listTransfers,
  openDatabase,
  revokeToken
} from './db.js';

const MAX_BODY_BYTES = 16 * 1024;
const MAX_URL_LENGTH = 2048;
const TRANSFER_ID = /^TRF-\d{3,}$/;
const PROTECTED_GETS = ['/api/inventory', '/api/transfers', '/api/audit'];
// Fixed dummy credentials so unknown usernames run the same scrypt work as
// known ones, avoiding a timing side channel for user enumeration.
const DUMMY_SALT = 'medistock-dummy-salt';
const DUMMY_HASH = '0'.repeat(128);
const PERMISSIONS = {
  admin: new Set(['read', 'transfer:approve', 'transfer:deny']),
  operator: new Set(['read', 'transfer:approve', 'transfer:deny']),
  viewer: new Set(['read'])
};

function sendJson(res, status, body, corsOrigin = '') {
  // 204 responses must not carry a body (or a non-zero content-length).
  const payload = status === 204 ? '' : JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
    'cache-control': 'no-store',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    ...(corsOrigin
      ? {
          'access-control-allow-origin': corsOrigin,
          'access-control-allow-methods': 'GET, POST, OPTIONS',
          'access-control-allow-headers': 'content-type, authorization',
          vary: 'Origin'
        }
      : {})
  });
  res.end(payload);
}

function assertJsonBodyHeaders(req) {
  const declaredLength = Number(req.headers['content-length']);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    throw new BackendError(413, 'Request body too large');
  }
  const hasBody = declaredLength > 0 || req.headers['transfer-encoding'] !== undefined;
  const contentType = String(req.headers['content-type'] ?? '')
    .split(';', 1)[0]
    .trim()
    .toLowerCase();
  if (hasBody && contentType !== 'application/json') {
    throw new BackendError(415, 'Content-Type must be application/json');
  }
}

async function readJsonBody(req) {
  assertJsonBodyHeaders(req);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new BackendError(413, 'Request body too large');
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new BackendError(400, 'JSON object body required');
    }
    return parsed;
  } catch (error) {
    if (error instanceof BackendError) throw error;
    throw new BackendError(400, 'Invalid JSON body');
  }
}

function authenticate(req, secret, db) {
  const header = req.headers.authorization ?? '';
  const match = /^Bearer\s+(\S+)$/.exec(header);
  if (!match) throw new BackendError(401, 'Authentication required');
  const payload = verifySessionToken(match[1], secret);
  // Same generic 401 for revoked tokens as for invalid/expired ones.
  if (!payload || isTokenRevoked(db, payload.jti)) {
    throw new BackendError(401, 'Invalid or expired session token');
  }
  return payload;
}

function authorize(user, permission) {
  if (!PERMISSIONS[user.role]?.has(permission)) {
    throw new BackendError(403, 'Forbidden for this role');
  }
}

function validateLoginBody(body) {
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!/^[a-z][a-z0-9_-]{1,31}$/.test(username) || password.length < 1 || password.length > 200) {
    throw new BackendError(400, 'Valid username and password are required');
  }
  return { username, password };
}

function corsOriginFor(req, corsOrigins) {
  const origin = req.headers.origin ?? '';
  return corsOrigins.includes(origin) ? origin : '';
}

function handlePreflight(req, res, corsOrigin) {
  if (req.method !== 'OPTIONS') return false;
  sendJson(res, corsOrigin ? 204 : 403, {}, corsOrigin);
  return true;
}

async function handleLogin(req, res, corsOrigin, { db, sessionSecret, loginAttempts }) {
  const ip = req.socket.remoteAddress ?? 'unknown';
  const now = Date.now();
  // Prune expired entries so the map cannot grow without bound.
  for (const [key, stamps] of loginAttempts) {
    const fresh = stamps.filter((ts) => now - ts < 60_000);
    if (fresh.length === 0) loginAttempts.delete(key);
    else loginAttempts.set(key, fresh);
  }
  const attempts = loginAttempts.get(ip) ?? [];
  if (attempts.length >= 20) throw new BackendError(429, 'Too many login attempts');
  attempts.push(now);
  loginAttempts.set(ip, attempts);
  const { username, password } = validateLoginBody(await readJsonBody(req));
  const user = findUser(db, username);
  const passwordOk = verifyPassword(
    password,
    user ? user.password_salt : DUMMY_SALT,
    user ? user.password_hash : DUMMY_HASH
  );
  if (!user || !passwordOk) {
    throw new BackendError(401, 'Invalid username or password');
  }
  sendJson(
    res,
    200,
    {
      token: createSessionToken(user, sessionSecret),
      user: { username: user.username, role: user.role }
    },
    corsOrigin
  );
}

function handleGet(res, path, url, user, corsOrigin, db) {
  authorize(user, 'read');
  if (path === '/api/inventory') sendJson(res, 200, { inventory: getInventory(db) }, corsOrigin);
  else if (path === '/api/transfers')
    sendJson(res, 200, { transfers: listTransfers(db) }, corsOrigin);
  else
    sendJson(res, 200, { audit: listAudit(db, Number(url.searchParams.get('limit'))) }, corsOrigin);
}

async function handleLogout(req, res, user, corsOrigin, db) {
  await readJsonBody(req);
  revokeToken(db, user.jti, user.exp, user.sub);
  sendJson(res, 200, { ok: true }, corsOrigin);
}

async function handleTransfer(req, res, transferMatch, user, corsOrigin, db) {
  const [, rawId, action] = transferMatch;
  let id;
  try {
    id = decodeURIComponent(rawId);
  } catch {
    // Malformed percent-encoding is a client error, not a 500.
    throw new BackendError(400, 'Invalid transfer id');
  }
  if (!TRANSFER_ID.test(id)) throw new BackendError(400, 'Invalid transfer id');
  authorize(user, action === 'approve' ? 'transfer:approve' : 'transfer:deny');
  await readJsonBody(req);
  const result =
    action === 'approve' ? approveTransfer(db, id, user.sub) : denyTransfer(db, id, user.sub);
  sendJson(res, 200, result, corsOrigin);
}

function classifyRoute(method, path) {
  if (method === 'GET' && path === '/api/health') return { kind: 'health' };
  if (method === 'POST' && path === '/api/auth/login') return { kind: 'login' };
  if (method === 'POST' && path === '/api/auth/logout') return { kind: 'logout' };
  if (method === 'GET' && PROTECTED_GETS.includes(path)) return { kind: 'get' };
  const transferMatch = /^\/api\/transfers\/([^/]+)\/(approve|deny)$/.exec(path);
  if (method === 'POST' && transferMatch) return { kind: 'transfer', transferMatch };
  return null;
}

/** @param {{ db: import('node:sqlite').DatabaseSync, sessionSecret: string, corsOrigins?: string[] }} options @returns {import('node:http').Server} */
export function createBackendServer({ db, sessionSecret, corsOrigins = [] }) {
  const loginAttempts = new Map();

  async function route(req, res) {
    if ((req.url ?? '').length > MAX_URL_LENGTH) throw new BackendError(414, 'URI too long');
    const url = new URL(req.url ?? '/', 'http://localhost');
    const corsOrigin = corsOriginFor(req, corsOrigins);
    res.corsOrigin = corsOrigin;
    if (handlePreflight(req, res, corsOrigin)) return;
    const matched = classifyRoute(req.method, url.pathname);
    if (!matched) throw new BackendError(404, 'Not found');
    if (matched.kind === 'health') {
      sendJson(
        res,
        200,
        { ok: true, service: 'medistock-backend', data: 'simulated-demo' },
        corsOrigin
      );
      return;
    }
    if (matched.kind === 'login') {
      await handleLogin(req, res, corsOrigin, { db, sessionSecret, loginAttempts });
      return;
    }
    const user = authenticate(req, sessionSecret, db);
    if (matched.kind === 'get') handleGet(res, url.pathname, url, user, corsOrigin, db);
    else if (matched.kind === 'logout') await handleLogout(req, res, user, corsOrigin, db);
    else await handleTransfer(req, res, matched.transferMatch, user, corsOrigin, db);
  }

  const server = createServer((req, res) => {
    route(req, res).catch((error) => {
      const status = error instanceof BackendError ? error.status : 500;
      const message = error instanceof BackendError ? error.message : 'Internal server error';
      if (status === 500) process.stderr.write(`backend error: ${error?.stack ?? error}\n`);
      if (!res.headersSent) sendJson(res, status, { error: message }, res.corsOrigin ?? '');
    });
  });
  // Bound slow-client (slowloris-style) exposure well below Node defaults.
  server.headersTimeout = 10_000;
  server.requestTimeout = 30_000;
  server.keepAliveTimeout = 5_000;
  return server;
}

/** @param {Record<string, string | undefined>} [env] @returns {{ server: import('node:http').Server, db: import('node:sqlite').DatabaseSync, config: ReturnType<typeof validateBackendEnv> }} */
export function startBackend(env = process.env) {
  const config = validateBackendEnv(env);
  if (config.usingDevSecret) {
    process.stderr.write(
      'WARNING: SESSION_SECRET not set; using development-only secret. Set SESSION_SECRET (>=32 chars) outside local demo use.\n'
    );
  }
  const db = openDatabase(config.dbPath, config.seedPasswords);
  const server = createBackendServer({
    db,
    sessionSecret: config.sessionSecret,
    corsOrigins: config.corsOrigins
  });
  server.listen(config.port, () => {
    process.stdout.write(`MediStock backend listening on http://127.0.0.1:${config.port}\n`);
  });
  return { server, db, config };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startBackend();
}
