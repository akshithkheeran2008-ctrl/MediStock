import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const BASE = 'https://api.example.test';

function jsonResponse(body, { ok = true, status = 200 } = {}) {
  return { ok, status, json: async () => body };
}

/** Fresh module per test so the in-memory session token never leaks. */
async function loadApi(url) {
  vi.resetModules();
  if (url === undefined) vi.stubEnv('VITE_API_URL', '');
  else vi.stubEnv('VITE_API_URL', url);
  return import('../src/services/api.js');
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('api client: VITE_API_URL unset (demo mode)', () => {
  it('is unconfigured and every call returns null without fetching', async () => {
    const api = await loadApi(undefined);
    expect(api.isApiConfigured()).toBe(false);
    await expect(api.healthCheck()).resolves.toBeNull();
    await expect(api.login('admin', 'secret')).resolves.toBeNull();
    await expect(api.fetchInventory()).resolves.toBeNull();
    await expect(api.fetchTransfers()).resolves.toBeNull();
    await expect(api.decideTransfer('TRF-004', 'approve')).resolves.toBeNull();
    await expect(api.logout()).resolves.toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('api client: VITE_API_URL set', () => {
  it('health ok (trailing slash on base is trimmed)', async () => {
    const api = await loadApi(`${BASE}/`);
    fetch.mockResolvedValue(jsonResponse({ ok: true, service: 'medistock-backend' }));
    expect(api.isApiConfigured()).toBe(true);
    await expect(api.healthCheck()).resolves.toMatchObject({ ok: true });
    expect(fetch).toHaveBeenCalledWith(
      `${BASE}/api/health`,
      expect.objectContaining({
        headers: expect.objectContaining({ 'content-type': 'application/json' })
      })
    );
  });

  it('health failure returns null instead of throwing', async () => {
    const api = await loadApi(BASE);
    fetch.mockRejectedValue(new Error('network down'));
    await expect(api.healthCheck()).resolves.toBeNull();
    fetch.mockResolvedValue(jsonResponse({ error: 'boom' }, { ok: false, status: 500 }));
    await expect(api.healthCheck()).resolves.toBeNull();
  });

  it('5xx bodies are never surfaced to callers (no internal detail leakage)', async () => {
    const api = await loadApi(BASE);
    fetch.mockResolvedValue(
      jsonResponse({ error: 'sqlite: no such table audit_events' }, { ok: false, status: 500 })
    );
    const error = await api.fetchInventory().catch((e) => e);
    expect(error).toBeInstanceOf(api.ApiError);
    expect(error.status).toBe(500);
    expect(error.message).toBe('HTTP 500');
  });

  it('login posts credentials and later calls carry the bearer token', async () => {
    const api = await loadApi(BASE);
    fetch
      .mockResolvedValueOnce(
        jsonResponse({ token: 'tok-123', user: { username: 'admin', role: 'admin' } })
      )
      .mockResolvedValueOnce(jsonResponse({ inventory: [] }))
      .mockResolvedValueOnce(jsonResponse({ transfers: [] }));

    await expect(api.login('admin', 'pw')).resolves.toMatchObject({ token: 'tok-123' });
    expect(fetch).toHaveBeenNthCalledWith(
      1,
      `${BASE}/api/auth/login`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ username: 'admin', password: 'pw' })
      })
    );

    await api.fetchInventory();
    expect(fetch).toHaveBeenNthCalledWith(
      2,
      `${BASE}/api/inventory`,
      expect.objectContaining({
        headers: expect.objectContaining({ authorization: 'Bearer tok-123' })
      })
    );
    await api.fetchTransfers();
    expect(fetch.mock.calls[2][0]).toBe(`${BASE}/api/transfers`);
  });

  it('login failure throws a typed ApiError with the HTTP status', async () => {
    const api = await loadApi(BASE);
    fetch.mockResolvedValue(
      jsonResponse({ error: 'Invalid username or password' }, { ok: false, status: 401 })
    );
    const error = await api.login('admin', 'wrong').catch((e) => e);
    expect(error).toBeInstanceOf(api.ApiError);
    expect(error.status).toBe(401);
    expect(error.message).toBe('Invalid username or password');
  });

  it('approve posts to the transfer route; failure throws typed error for local fallback', async () => {
    const api = await loadApi(BASE);
    fetch.mockResolvedValueOnce(jsonResponse({ id: 'TRF-004', status: 'APPROVED' }));
    await expect(api.decideTransfer('TRF-004', 'approve')).resolves.toMatchObject({
      status: 'APPROVED'
    });
    expect(fetch).toHaveBeenCalledWith(
      `${BASE}/api/transfers/TRF-004/approve`,
      expect.objectContaining({ method: 'POST', body: '{}' })
    );

    // Caller (useSupplyState) catches this and applies the decision locally.
    fetch.mockRejectedValueOnce(new Error('offline'));
    const networkError = await api.decideTransfer('TRF-004', 'deny').catch((e) => e);
    expect(networkError).toBeInstanceOf(api.ApiError);
    expect(networkError.status).toBe(0);

    fetch.mockResolvedValueOnce(
      jsonResponse({ error: 'Transfer already approved' }, { ok: false, status: 409 })
    );
    const conflict = await api.decideTransfer('TRF-004', 'approve').catch((e) => e);
    expect(conflict).toBeInstanceOf(api.ApiError);
    expect(conflict.status).toBe(409);
  });
});

describe('api client: logout', () => {
  it('posts to /api/auth/logout with the bearer token, then sends no token', async () => {
    const api = await loadApi(BASE);
    fetch
      .mockResolvedValueOnce(
        jsonResponse({ token: 'tok-123', user: { username: 'admin', role: 'admin' } })
      )
      .mockResolvedValueOnce(jsonResponse({ ok: true }))
      .mockResolvedValueOnce(jsonResponse({ inventory: [] }));

    await api.login('admin', 'pw');
    await expect(api.logout()).resolves.toMatchObject({ ok: true });
    expect(fetch).toHaveBeenNthCalledWith(
      2,
      `${BASE}/api/auth/logout`,
      expect.objectContaining({
        method: 'POST',
        body: '{}',
        headers: expect.objectContaining({ authorization: 'Bearer tok-123' })
      })
    );

    await api.fetchInventory();
    expect(fetch.mock.calls[2][1].headers).not.toHaveProperty('authorization');

    // Second logout with no session is a no-op and does not fetch.
    await expect(api.logout()).resolves.toBeNull();
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('clears the in-memory token even when the logout call fails', async () => {
    const api = await loadApi(BASE);
    fetch
      .mockResolvedValueOnce(
        jsonResponse({ token: 'tok-123', user: { username: 'admin', role: 'admin' } })
      )
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(jsonResponse({ inventory: [] }));

    await api.login('admin', 'pw');
    const error = await api.logout().catch((e) => e);
    expect(error).toBeInstanceOf(api.ApiError);
    await api.fetchInventory();
    expect(fetch.mock.calls[2][1].headers).not.toHaveProperty('authorization');
  });

  it('a failed re-login drops the previous session token', async () => {
    const api = await loadApi(BASE);
    fetch
      .mockResolvedValueOnce(
        jsonResponse({ token: 'tok-123', user: { username: 'admin', role: 'admin' } })
      )
      .mockResolvedValueOnce(jsonResponse({ error: 'nope' }, { ok: false, status: 401 }))
      .mockResolvedValueOnce(jsonResponse({ inventory: [] }));

    await api.login('admin', 'pw');
    await expect(api.login('admin', 'wrong')).rejects.toBeInstanceOf(api.ApiError);
    await api.fetchInventory();
    expect(fetch.mock.calls[2][1].headers).not.toHaveProperty('authorization');
  });

  it('rejects API base URLs with embedded credentials or non-https remote hosts', async () => {
    for (const url of [
      'https://user:pass@api.example.test',
      'https://api.example.test/?x=1',
      'http://api.example.test'
    ]) {
      const api = await loadApi(url);
      expect(api.isApiConfigured()).toBe(false);
      await expect(api.healthCheck()).resolves.toBeNull();
    }
    expect(fetch).not.toHaveBeenCalled();
  });
});
