import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDatabase } from '../backend/db.js';
import { createBackendServer } from '../backend/server.js';
import { createSessionToken, verifySessionToken } from '../backend/auth.js';
import { validateBackendEnv } from '../backend/config.js';
import { isTokenRevoked, pruneRevokedTokens, revokeToken } from '../backend/db.js';

// Security-audit regression tests (2026-12-09 pass): CORS allowlist,
// login rate limiting, response security headers, session-token tamper
// resistance, and request-body limits. These lock in behaviour that
// tests/backend.test.js (auth/RBAC/persistence) did not cover.
// In-memory DB + ephemeral port; no files, no network beyond loopback.

const SECRET = 'test-session-secret-at-least-32-characters';
const SEED = {
  admin: 'admin-demo-password',
  operator: 'operator-demo-password',
  viewer: 'viewer-demo-password'
};
const ALLOWED_ORIGIN = 'https://medistock.example.test';
const EVIL_ORIGIN = 'https://evil.example.test';

let db;
let server;
let base;

beforeAll(async () => {
  db = openDatabase(':memory:', SEED);
  server = createBackendServer({ db, sessionSecret: SECRET, corsOrigins: [ALLOWED_ORIGIN] });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  db.close();
});

describe('backend CORS allowlist', () => {
  it('preflight from an allowlisted origin gets that exact origin echoed, never *', async () => {
    const res = await fetch(`${base}/api/inventory`, {
      method: 'OPTIONS',
      headers: { origin: ALLOWED_ORIGIN, 'access-control-request-method': 'GET' }
    });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe(ALLOWED_ORIGIN);
    expect(res.headers.get('access-control-allow-origin')).not.toBe('*');
    expect(res.headers.get('access-control-allow-credentials')).toBeNull();
    expect(res.headers.get('vary')).toContain('Origin');
  });

  it('preflight from a non-allowlisted origin is 403 with no CORS grant', async () => {
    const res = await fetch(`${base}/api/inventory`, {
      method: 'OPTIONS',
      headers: { origin: EVIL_ORIGIN, 'access-control-request-method': 'GET' }
    });
    expect(res.status).toBe(403);
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('actual responses carry no CORS grant for a non-allowlisted origin', async () => {
    const res = await fetch(`${base}/api/health`, { headers: { origin: EVIL_ORIGIN } });
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });
});

describe('backend response security headers', () => {
  it('JSON responses ship nosniff / frame-deny / no-referrer / restrictive CSP / no-store', async () => {
    const res = await fetch(`${base}/api/health`);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(res.headers.get('cache-control')).toBe('no-store');
  });
});

describe('session token tamper resistance', () => {
  it('rejects a token whose payload was altered after signing', () => {
    const token = createSessionToken({ username: 'viewer', role: 'viewer' }, SECRET);
    const [, signature] = token.split('.');
    const forgedPayload = Buffer.from(
      JSON.stringify({
        sub: 'viewer',
        role: 'admin',
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 3600
      }),
      'utf8'
    ).toString('base64url');
    expect(verifySessionToken(`${forgedPayload}.${signature}`, SECRET)).toBeNull();
  });

  it('rejects expired tokens and tokens signed with another secret', () => {
    const now = Math.floor(Date.now() / 1000);
    const expired = createSessionToken({ username: 'admin', role: 'admin' }, SECRET, now - 7200);
    expect(verifySessionToken(expired, SECRET, now)).toBeNull();
    const valid = createSessionToken({ username: 'admin', role: 'admin' }, SECRET, now);
    expect(
      verifySessionToken(valid, 'a-different-secret-that-is-also-long-enough', now)
    ).toBeNull();
    expect(verifySessionToken(valid, SECRET, now)?.role).toBe('admin');
  });
});

describe('request body limits', () => {
  it('oversized login body is 413 and malformed JSON is a generic 400', async () => {
    const big = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'x'.repeat(20 * 1024) })
    });
    expect(big.status).toBe(413);

    const bad = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{not json'
    });
    expect(bad.status).toBe(400);
    const body = await bad.json();
    expect(body.error).toBe('Invalid JSON body');
    expect(JSON.stringify(body)).not.toMatch(/at .*\(|node:|stack/i);
  });
});

describe('login rate limiting', () => {
  it('returns 429 after 20 login attempts from one IP within a minute', async () => {
    // Fresh server so the shared suite server's counter is not polluted.
    const rlDb = openDatabase(':memory:', SEED);
    const rlServer = createBackendServer({ db: rlDb, sessionSecret: SECRET, corsOrigins: [] });
    await new Promise((resolve) => rlServer.listen(0, '127.0.0.1', resolve));
    const rlBase = `http://127.0.0.1:${rlServer.address().port}`;
    try {
      let lastStatus = 0;
      for (let i = 0; i < 21; i++) {
        const res = await fetch(`${rlBase}/api/auth/login`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ username: 'admin', password: 'wrong-password' })
        });
        lastStatus = res.status;
        await res.text();
        if (i < 20) expect(lastStatus).toBe(401);
      }
      expect(lastStatus).toBe(429);
    } finally {
      await new Promise((resolve) => rlServer.close(resolve));
      rlDb.close();
    }
  });
});

describe('logout revocation primitives', () => {
  it('revoked jti is denied, other jtis are not, expired rows are pruned', () => {
    const now = Math.floor(Date.now() / 1000);
    revokeToken(db, 'a'.repeat(32), now + 3600, 'admin', now);
    expect(isTokenRevoked(db, 'a'.repeat(32), now)).toBe(true);
    expect(isTokenRevoked(db, 'b'.repeat(32), now)).toBe(false);
    expect(isTokenRevoked(db, '', now)).toBe(true);
    // An already-expired denylist row never denies and is pruned on sight.
    revokeToken(db, 'c'.repeat(32), now - 10, 'admin', now);
    expect(isTokenRevoked(db, 'c'.repeat(32), now)).toBe(false);
    expect(pruneRevokedTokens(db, now + 7200)).toBeGreaterThanOrEqual(1);
    expect(isTokenRevoked(db, 'a'.repeat(32), now + 7200)).toBe(false);
  });

  it('tokens carry unique jtis and a token without jti is rejected even if signed', () => {
    const now = Math.floor(Date.now() / 1000);
    const one = createSessionToken({ username: 'admin', role: 'admin' }, SECRET, now);
    const two = createSessionToken({ username: 'admin', role: 'admin' }, SECRET, now);
    expect(one).not.toBe(two);
    expect(verifySessionToken(one, SECRET, now)?.jti).toMatch(/^[a-f0-9]{32}$/);
    expect(verifySessionToken('x'.repeat(3000), SECRET, now)).toBeNull();
  });
});

describe('backend hardening (2026-12-09 security pass)', () => {
  it('preflight 204 has an empty body and responses carry Permissions-Policy', async () => {
    const res = await fetch(`${base}/api/inventory`, {
      method: 'OPTIONS',
      headers: { origin: ALLOWED_ORIGIN, 'access-control-request-method': 'GET' }
    });
    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
    const health = await fetch(`${base}/api/health`);
    expect(health.headers.get('permissions-policy')).toContain('camera=()');
  });

  it('non-JSON content type on login is 415; over-long URI is 414', async () => {
    const wrongType = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: JSON.stringify({ username: 'admin', password: SEED.admin })
    });
    expect(wrongType.status).toBe(415);
    const long = await fetch(`${base}/api/health?x=${'a'.repeat(3000)}`);
    expect(long.status).toBe(414);
  });

  it('malformed percent-encoding / injection-shaped transfer ids are 400, never 500', async () => {
    const loginRes = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: SEED.admin })
    });
    const { token } = await loginRes.json();
    for (const id of ['%E0%A4%A', encodeURIComponent("TRF-004' OR '1'='1"), '..%2f..%2fetc']) {
      const res = await fetch(`${base}/api/transfers/${id}/approve`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: '{}'
      });
      expect(res.status).toBe(400);
      await res.text();
    }
  });

  it('CORS_ORIGIN wildcard / path / trailing slash are rejected at startup', () => {
    const env = { MEDISTOCK_ALLOW_DEV_DEFAULTS: '1' };
    expect(() => validateBackendEnv({ ...env, CORS_ORIGIN: '*' })).toThrow(/CORS_ORIGIN/);
    expect(() => validateBackendEnv({ ...env, CORS_ORIGIN: 'https://x.example.test/' })).toThrow(
      /CORS_ORIGIN/
    );
    expect(
      validateBackendEnv({ ...env, CORS_ORIGIN: 'https://x.example.test,http://localhost:5173' })
        .corsOrigins
    ).toEqual(['https://x.example.test', 'http://localhost:5173']);
    // Demo defaults behaviour is preserved.
    expect(validateBackendEnv(env).usingDevSecret).toBe(true);
  });

  it('server timeouts bound slow clients', () => {
    expect(server.headersTimeout).toBe(10_000);
    expect(server.requestTimeout).toBe(30_000);
    expect(server.keepAliveTimeout).toBe(5_000);
  });
});

describe('backend HTTP auth/RBAC/malformed-request hardening', () => {
  async function loginToken(username, password) {
    const res = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    return (await res.json()).token;
  }
  const withToken = (path, token, options = {}) =>
    fetch(`${base}${path}`, {
      ...options,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }
    });

  it('tampered and expired tokens get the same generic 401 over HTTP', async () => {
    const viewer = createSessionToken({ username: 'viewer', role: 'viewer' }, SECRET);
    const [payload, signature] = viewer.split('.');
    const forged = Buffer.from(
      JSON.stringify({
        ...JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')),
        role: 'admin'
      }),
      'utf8'
    ).toString('base64url');
    const expired = createSessionToken(
      { username: 'admin', role: 'admin' },
      SECRET,
      Math.floor(Date.now() / 1000) - 7200
    );
    for (const token of [`${forged}.${signature}`, expired, 'not-a-token', '']) {
      const res = await withToken('/api/inventory', token);
      expect(res.status).toBe(401);
      expect((await res.json()).error).toMatch(/Authentication required|Invalid or expired/);
    }
  });

  it('viewer may read but approve AND deny are 403 and move no stock', async () => {
    const viewerToken = await loginToken('viewer', SEED.viewer);
    expect((await withToken('/api/inventory', viewerToken)).status).toBe(200);
    for (const action of ['approve', 'deny']) {
      const res = await withToken(`/api/transfers/TRF-004/${action}`, viewerToken, {
        method: 'POST',
        body: '{}'
      });
      expect(res.status).toBe(403);
      await res.text();
    }
    const transfers = await (await withToken('/api/transfers', viewerToken)).json();
    expect(transfers.transfers.find((t) => t.id === 'TRF-004').status).toBe('PENDING');
  });

  it('malformed bodies/routes are generic client errors, never 500', async () => {
    const cases = [
      // Non-object JSON body.
      fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '["admin"]'
      }),
      // Wrong-typed / missing login fields.
      fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 42 })
      }),
      // Unknown route and wrong method on a known route.
      fetch(`${base}/api/nope`),
      fetch(`${base}/api/inventory`, { method: 'DELETE' })
    ];
    for (const pending of cases) {
      const res = await pending;
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.status).toBeLessThan(500);
      const body = await res.json();
      expect(JSON.stringify(body)).not.toMatch(/sqlite|stack|node:|SELECT |INSERT /i);
    }
  });
});

describe('backend transaction rollback + generic 500', () => {
  it('a failure after stock mutation rolls everything back and leaks no internals', async () => {
    const rbDb = openDatabase(':memory:', SEED);
    const rbServer = createBackendServer({ db: rbDb, sessionSecret: SECRET, corsOrigins: [] });
    await new Promise((resolve) => rbServer.listen(0, '127.0.0.1', resolve));
    const rbBase = `http://127.0.0.1:${rbServer.address().port}`;
    try {
      const loginRes = await fetch(`${rbBase}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: SEED.admin })
      });
      const { token } = await loginRes.json();
      const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
      const stockA = async () => {
        const inv = await (await fetch(`${rbBase}/api/inventory`, { headers })).json();
        return inv.inventory.find((r) => r.facilityId === 'FAC-A' && r.medicineId === 'MED-X')
          .stock;
      };
      expect(await stockA()).toBe(5);
      // Fail the audit insert, which runs AFTER batch/stock/status mutation
      // inside the same transaction: everything must roll back.
      rbDb.exec(
        `CREATE TRIGGER fail_audit BEFORE INSERT ON audit_events
         WHEN NEW.action = 'TRANSFER_APPROVED'
         BEGIN SELECT RAISE(ABORT, 'forced audit failure'); END`
      );
      const res = await fetch(`${rbBase}/api/transfers/TRF-004/approve`, {
        method: 'POST',
        headers,
        body: '{}'
      });
      expect(res.status).toBe(500);
      const body = await res.json();
      expect(body).toEqual({ error: 'Internal server error' });
      expect(JSON.stringify(body)).not.toMatch(/sqlite|trigger|audit_events|forced/i);
      expect(await stockA()).toBe(5);
      const transfers = await (await fetch(`${rbBase}/api/transfers`, { headers })).json();
      expect(transfers.transfers.find((t) => t.id === 'TRF-004').status).toBe('PENDING');
      // Removing the fault lets the same approval succeed cleanly.
      rbDb.exec('DROP TRIGGER fail_audit');
      const ok = await fetch(`${rbBase}/api/transfers/TRF-004/approve`, {
        method: 'POST',
        headers,
        body: '{}'
      });
      expect(ok.status).toBe(200);
      await ok.text();
      expect(await stockA()).toBe(26);
    } finally {
      await new Promise((resolve) => rbServer.close(resolve));
      rbDb.close();
    }
  });
});
