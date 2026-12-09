import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDatabase } from '../backend/db.js';
import { createBackendServer } from '../backend/server.js';
import { validateBackendEnv } from '../backend/config.js';

const SECRET = 'test-session-secret-at-least-32-characters';
const SEED = {
  admin: 'admin-demo-password',
  operator: 'operator-demo-password',
  viewer: 'viewer-demo-password'
};

let dir;
let dbPath;
let db;
let server;
let base;
let adminToken;
let viewerToken;

async function start() {
  db = openDatabase(dbPath, SEED);
  server = createBackendServer({ db, sessionSecret: SECRET });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
}

async function stop() {
  await new Promise((resolve) => server.close(resolve));
  db.close();
}

async function login(username, password) {
  return fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password })
  });
}

function authed(path, token, options = {}) {
  return fetch(`${base}${path}`, {
    ...options,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }
  });
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'medistock-backend-'));
  dbPath = join(dir, 'test.sqlite');
  await start();
  adminToken = (await (await login('admin', SEED.admin)).json()).token;
  viewerToken = (await (await login('viewer', SEED.viewer)).json()).token;
});

afterAll(async () => {
  await stop();
  rmSync(dir, { recursive: true, force: true });
});

describe('backend auth and RBAC', () => {
  it('health is public and labelled simulated', async () => {
    const res = await fetch(`${base}/api/health`);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toBe('simulated-demo');
  });

  it('login succeeds with correct password and fails generically otherwise', async () => {
    expect((await login('operator', SEED.operator)).status).toBe(200);
    expect((await login('operator', 'wrong-password')).status).toBe(401);
    expect((await login('nobody', 'whatever')).status).toBe(401);
  });

  it('unauthenticated reads are 401 and viewer mutations are 403', async () => {
    expect((await fetch(`${base}/api/inventory`)).status).toBe(401);
    const transfers = await (await authed('/api/transfers', viewerToken)).json();
    const id = transfers.transfers[0].id;
    const res = await authed(`/api/transfers/${id}/approve`, viewerToken, {
      method: 'POST',
      body: '{}'
    });
    expect(res.status).toBe(403);
  });

  it('env validation requires SESSION_SECRET in production', () => {
    expect(() => validateBackendEnv({ NODE_ENV: 'production' })).toThrow(/SESSION_SECRET/);
    expect(
      validateBackendEnv({
        SESSION_SECRET: SECRET,
        ADMIN_PASSWORD: 'strong-admin-pass',
        OPERATOR_PASSWORD: 'strong-operator-pass',
        VIEWER_PASSWORD: 'strong-viewer-pass'
      }).usingDevSecret
    ).toBe(false);
    expect(() => validateBackendEnv({})).toThrow(/SESSION_SECRET/);
  });
});

describe('backend persistent transfer execution', () => {
  it('approve moves stock atomically, duplicate is blocked, audit persists', async () => {
    const before = await (await authed('/api/inventory', adminToken)).json();
    const transfers = await (await authed('/api/transfers', adminToken)).json();
    const trf004 = transfers.transfers.find((t) => t.id === 'TRF-004');
    expect(trf004).toBeTruthy();
    const stockOf = (inv, facilityId) =>
      inv.inventory.find((r) => r.facilityId === facilityId && r.medicineId === 'MED-X').stock;
    expect(stockOf(before, 'FAC-A')).toBe(5);
    expect(stockOf(before, 'FAC-B')).toBe(100);

    const approved = await authed('/api/transfers/TRF-004/approve', adminToken, {
      method: 'POST',
      body: '{}'
    });
    expect(approved.status).toBe(200);
    const approvedBody = await approved.json();
    expect(approvedBody.status).toBe('APPROVED');
    expect(approvedBody.allocations[0]).toMatchObject({
      batchId: 'BX-101',
      qty: 21,
      expiryDays: 21
    });

    const duplicate = await authed('/api/transfers/TRF-004/approve', adminToken, {
      method: 'POST',
      body: '{}'
    });
    expect(duplicate.status).toBe(409);

    const after = await (await authed('/api/inventory', adminToken)).json();
    expect(stockOf(after, 'FAC-A')).toBe(26);
    expect(stockOf(after, 'FAC-B')).toBe(79);
    const receiver = after.inventory.find(
      (r) => r.facilityId === 'FAC-A' && r.medicineId === 'MED-X'
    );
    expect(receiver.batches.some((b) => b.batchId === 'BX-101-TX-TRF-004' && b.qty === 21)).toBe(
      true
    );

    const audit = await (await authed('/api/audit', adminToken)).json();
    expect(
      audit.audit.some((e) => e.action === 'TRANSFER_APPROVED' && e.target === 'TRF-004')
    ).toBe(true);
  });

  it('deny marks transfer denied without moving stock', async () => {
    const res = await authed('/api/transfers/TRF-001/deny', adminToken, {
      method: 'POST',
      body: '{}'
    });
    expect(res.status).toBe(200);
    expect((await res.json()).status).toBe('DENIED');
  });

  it('data survives closing and reopening the database', async () => {
    await stop();
    await start();
    adminToken = (await (await login('admin', SEED.admin)).json()).token;
    const inventory = await (await authed('/api/inventory', adminToken)).json();
    const a = inventory.inventory.find((r) => r.facilityId === 'FAC-A' && r.medicineId === 'MED-X');
    expect(a.stock).toBe(26);
    const transfers = await (await authed('/api/transfers', adminToken)).json();
    expect(transfers.transfers.find((t) => t.id === 'TRF-004').status).toBe('APPROVED');
    const audit = await (await authed('/api/audit', adminToken)).json();
    expect(audit.audit.length).toBeGreaterThan(1);
  });
});

describe('backend logout / token revocation', () => {
  const logout = (token) =>
    fetch(`${base}/api/auth/logout`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {})
      },
      body: '{}'
    });

  it('login -> logout -> reuse is 401; a second session still works; unauth logout is 401', async () => {
    const tokenA = (await (await login('operator', SEED.operator)).json()).token;
    const tokenB = (await (await login('operator', SEED.operator)).json()).token;
    // Same user, same second: tokens must still differ (unique jti), or
    // revoking one would revoke both.
    expect(tokenA).not.toBe(tokenB);
    const payload = JSON.parse(Buffer.from(tokenA.split('.')[0], 'base64url').toString('utf8'));
    expect(payload.jti).toMatch(/^[a-f0-9]{32}$/);

    expect((await authed('/api/inventory', tokenA)).status).toBe(200);
    expect((await logout()).status).toBe(401);
    expect((await logout(tokenA)).status).toBe(200);

    expect((await authed('/api/inventory', tokenA)).status).toBe(401);
    expect((await logout(tokenA)).status).toBe(401);
    expect((await authed('/api/inventory', tokenB)).status).toBe(200);

    const audit = await (await authed('/api/audit', tokenB)).json();
    expect(audit.audit.some((e) => e.action === 'LOGOUT' && e.actor === 'operator')).toBe(true);
    expect(JSON.stringify(audit)).not.toContain(tokenA);

    // Revocation is persisted in SQLite, not just in memory.
    await stop();
    await start();
    expect((await authed('/api/inventory', tokenA)).status).toBe(401);
    expect((await authed('/api/inventory', tokenB)).status).toBe(200);
  });
});
