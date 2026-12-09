import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDatabase } from '../backend/db.js';
import { createBackendServer } from '../backend/server.js';
import { createSessionToken, verifySessionToken } from '../backend/auth.js';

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
