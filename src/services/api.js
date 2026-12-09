/// <reference types="vite/client" />
/**
 * Optional backend client. Inert unless VITE_API_URL is set at build time:
 * every call then returns null without touching the network, so the default
 * demo mode is unchanged. When configured, failures throw ApiError (health
 * check returns null instead) so callers can fall back to local state.
 * The session token is kept in memory only, never in web storage.
 *
 * CSP / deploy note: the shipped Content-Security-Policy (index.html meta,
 * vercel.json and netlify.toml headers) sets
 *   connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com
 * so a cross-origin backend is BLOCKED by the browser until its exact origin
 * is added. When deploying with VITE_API_URL=https://<backend-origin>, add
 * that one origin (never '*') to connect-src in ALL THREE files, e.g.
 *   connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com https://medistock-backend.onrender.com
 * A same-origin backend (reverse-proxied under the frontend origin) needs no
 * CSP change. CORS_ORIGIN on the backend must likewise list the frontend
 * origin exactly.
 */
export class ApiError extends Error {
  /**
   * @param {string} message
   * @param {number} [status]
   */
  constructor(message, status = 0) {
    super(message);
    this.status = status;
  }
}

let token = '';
const base = () => {
  const raw = String(import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');
  if (!raw) return '';
  try {
    const url = new URL(raw);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    // Reject embedded credentials / query / fragment: they have no legitimate
    // use in an API base URL and credentials would leak into request URLs.
    if (url.username || url.password || url.search || url.hash) return '';
    return url.protocol === 'https:' || (local && url.protocol === 'http:') ? raw : '';
  } catch {
    return '';
  }
};
export const isApiConfigured = () => base() !== '';

/**
 * @template T
 * @param {string} path
 * @param {RequestInit} [opts]
 * @returns {Promise<T | null>} parsed JSON body, or null when unconfigured
 */
async function req(path, opts = {}) {
  if (!base()) return null;
  let res;
  try {
    res = await fetch(base() + path, {
      signal: AbortSignal.timeout(5000),
      ...opts,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...opts.headers
      }
    });
  } catch {
    throw new ApiError('Backend unreachable');
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    // Never surface a 5xx body: it may carry internal server/database
    // detail. Client (4xx) errors are safe, useful, and length-capped.
    const serverMessage =
      res.status < 500 && body && typeof body.error === 'string' ? body.error.slice(0, 200) : '';
    throw new ApiError(serverMessage || `HTTP ${res.status}`, res.status);
  }
  return body;
}

/** @returns {Promise<import('./types.js').ApiHealth | null>} health payload, or null when unset/unreachable */
export async function healthCheck() {
  try {
    return await req('/api/health');
  } catch {
    return null;
  }
}

/**
 * @param {string} username
 * @param {string} password
 * @returns {Promise<import('./types.js').ApiLoginResult | null>} `{ token, user }`, or null when unconfigured
 */
export async function login(username, password) {
  // Drop any previous session first: a failed re-login must not leave the
  // client silently acting as the earlier identity.
  token = '';
  const result = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password })
  });
  token = typeof result?.token === 'string' ? result.token : '';
  return result;
}

/**
 * Revoke the current session server-side (POST /api/auth/logout) and always
 * clear the in-memory token, even if the backend is unreachable or rejects
 * the call (the error still propagates so callers can warn that server-side
 * revocation may not have happened). No-op returning null when unconfigured
 * (demo mode) or when there is no session token.
 * @returns {Promise<import('./types.js').ApiLogoutResult | null>} `{ ok: true }`, or null when unconfigured/no session
 */
export async function logout() {
  if (!base() || !token) {
    token = '';
    return null;
  }
  try {
    return await req('/api/auth/logout', { method: 'POST', body: '{}' });
  } finally {
    token = '';
  }
}

/** @returns {Promise<import('./types.js').ApiInventoryResult | null>} */
export const fetchInventory = () => req('/api/inventory');
/** @returns {Promise<import('./types.js').ApiTransfersResult | null>} */
export const fetchTransfers = () => req('/api/transfers');

/**
 * @param {string} id transfer id, e.g. TRF-004
 * @param {import('./types.js').TransferDecision} decision
 * @returns {Promise<import('./types.js').ApiTransferDecisionResult | null>}
 */
export const decideTransfer = (id, decision) =>
  req(`/api/transfers/${encodeURIComponent(id)}/${encodeURIComponent(decision)}`, {
    method: 'POST',
    body: '{}'
  });
