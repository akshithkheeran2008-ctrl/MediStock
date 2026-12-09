/// <reference types="vite/client" />
/**
 * Optional backend client. Inert unless VITE_API_URL is set at build time:
 * every call then returns null without touching the network, so the default
 * demo mode is unchanged. When configured, failures throw ApiError (health
 * check returns null instead) so callers can fall back to local state.
 * The session token is kept in memory only, never in web storage.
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
    const local = ['localhost', '127.0.0.1'].includes(url.hostname);
    return url.protocol === 'https:' || local ? raw : '';
  } catch {
    return '';
  }
};
export const isApiConfigured = () => base() !== '';

/**
 * @param {string} path
 * @param {RequestInit} [opts]
 * @returns {Promise<any>} parsed JSON body, or null when unconfigured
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
  if (!res.ok) throw new ApiError(body?.error ?? `HTTP ${res.status}`, res.status);
  return body;
}

/** @returns {Promise<any>} health payload, or null when unset/unreachable */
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
 * @returns {Promise<any>} `{ token, user }`, or null when unconfigured
 */
export async function login(username, password) {
  const result = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password })
  });
  token = result?.token ?? token;
  return result;
}

export const fetchInventory = () => req('/api/inventory');
export const fetchTransfers = () => req('/api/transfers');

/**
 * @param {string} id transfer id, e.g. TRF-004
 * @param {'approve' | 'deny'} decision
 */
export const decideTransfer = (id, decision) =>
  req(`/api/transfers/${encodeURIComponent(id)}/${decision}`, { method: 'POST', body: '{}' });
