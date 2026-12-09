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
  listAudit,
  listTransfers,
  openDatabase
} from './db.js';

const MAX_BODY_BYTES = 16 * 1024;
const TRANSFER_ID = /^TRF-\d{3,}$/;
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
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
    'cache-control': 'no-store',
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

async function readJsonBody(req) {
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

function authenticate(req, secret) {
  const header = req.headers.authorization ?? '';
  const match = /^Bearer\s+(.+)$/.exec(header);
  if (!match) throw new BackendError(401, 'Authentication required');
  const payload = verifySessionToken(match[1], secret);
  if (!payload) throw new BackendError(401, 'Invalid or expired session token');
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

export function createBackendServer({ db, sessionSecret, corsOrigins = [] }) {
  const loginAttempts = new Map();

  async function handleLogin(req, res, corsOrigin) {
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
    sendJson(res, 200, {
      token: createSessionToken(user, sessionSecret),
      user: { username: user.username, role: user.role }
    }, corsOrigin);
  }

  function handleGet(res, path, url, user, corsOrigin) {
    authorize(user, 'read');
    if (path === '/api/inventory') sendJson(res, 200, { inventory: getInventory(db) }, corsOrigin);
    else if (path === '/api/transfers') sendJson(res, 200, { transfers: listTransfers(db) }, corsOrigin);
    else sendJson(res, 200, { audit: listAudit(db, Number(url.searchParams.get('limit'))) }, corsOrigin);
  }

  async function handleTransfer(req, res, transferMatch, user, corsOrigin) {
    const [, rawId, action] = transferMatch;
    const id = decodeURIComponent(rawId);
    if (!TRANSFER_ID.test(id)) throw new BackendError(400, 'Invalid transfer id');
    authorize(user, action === 'approve' ? 'transfer:approve' : 'transfer:deny');
    await readJsonBody(req);
    const result =
      action === 'approve' ? approveTransfer(db, id, user.sub) : denyTransfer(db, id, user.sub);
    sendJson(res, 200, result, corsOrigin);
  }

  async function route(req, res) {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname;
    const corsOrigin = corsOriginFor(req, corsOrigins);
    res.corsOrigin = corsOrigin;
    if (handlePreflight(req, res, corsOrigin)) return;
    if (req.method === 'GET' && path === '/api/health') {
      sendJson(res, 200, { ok: true, service: 'medistock-backend', data: 'simulated-demo' }, corsOrigin);
      return;
    }
    if (req.method === 'POST' && path === '/api/auth/login') {
      await handleLogin(req, res, corsOrigin);
      return;
    }
    const transferMatch = /^\/api\/transfers\/([^/]+)\/(approve|deny)$/.exec(path);
    const isGet =
      req.method === 'GET' && ['/api/inventory', '/api/transfers', '/api/audit'].includes(path);
    if (!isGet && !(req.method === 'POST' && transferMatch))
      throw new BackendError(404, 'Not found');
    const user = authenticate(req, sessionSecret);
    if (isGet) handleGet(res, path, url, user, corsOrigin);
    else await handleTransfer(req, res, transferMatch, user, corsOrigin);
  }

  return createServer((req, res) => {
    route(req, res).catch((error) => {
      const status = error instanceof BackendError ? error.status : 500;
      const message = error instanceof BackendError ? error.message : 'Internal server error';
      if (status === 500) process.stderr.write(`backend error: ${error?.stack ?? error}\n`);
      if (!res.headersSent) sendJson(res, status, { error: message }, res.corsOrigin ?? '');
    });
  });
}

export function startBackend(env = process.env) {
  const config = validateBackendEnv(env);
  if (config.usingDevSecret) {
    process.stderr.write(
      'WARNING: SESSION_SECRET not set; using development-only secret. Set SESSION_SECRET (>=32 chars) outside local demo use.\n'
    );
  }
  const db = openDatabase(config.dbPath, config.seedPasswords);
  const server = createBackendServer({ db, sessionSecret: config.sessionSecret, corsOrigins: config.corsOrigins });
  server.listen(config.port, () => {
    process.stdout.write(`MediStock backend listening on http://127.0.0.1:${config.port}\n`);
  });
  return { server, db, config };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startBackend();
}
