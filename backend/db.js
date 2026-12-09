/**
 * @file db.js
 * SQLite persistence for the optional backend: seeded simulated inventory,
 * transfer decisions applied atomically (FEFO), hash-chained audit events,
 * and the revoked-token denylist. All data is simulated demo data.
 */
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { STOCK } from '../src/data/inventory.js';
import { analyseAll } from '../src/services/index.js';
import { hashPassword } from './auth.js';

/** Error carrying the HTTP status the server should return. */
export class BackendError extends Error {
  /** @param {number} status @param {string} message */
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  username TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('admin','operator','viewer')),
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS stock (
  facility_id TEXT NOT NULL,
  medicine_id TEXT NOT NULL,
  stock INTEGER NOT NULL CHECK (stock >= 0),
  history_json TEXT NOT NULL,
  PRIMARY KEY (facility_id, medicine_id)
);
CREATE TABLE IF NOT EXISTS batches (
  batch_id TEXT NOT NULL,
  facility_id TEXT NOT NULL,
  medicine_id TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK (qty >= 0),
  expiry_days INTEGER NOT NULL,
  PRIMARY KEY (batch_id, facility_id, medicine_id)
);
CREATE TABLE IF NOT EXISTS transfers (
  id TEXT PRIMARY KEY,
  medicine_id TEXT NOT NULL,
  medicine_name TEXT NOT NULL,
  from_facility_id TEXT NOT NULL,
  to_facility_id TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK (qty > 0),
  urgency TEXT NOT NULL,
  distance_km INTEGER NOT NULL,
  source_batch_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','DENIED')),
  decided_by TEXT,
  decided_at TEXT
);
CREATE TABLE IF NOT EXISTS audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL,
  detail_json TEXT NOT NULL,
  prev_hash TEXT NOT NULL,
  hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS revoked_tokens (
  jti TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL,
  revoked_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_revoked_tokens_expires ON revoked_tokens (expires_at);
`;

function appendAudit(db, actor, action, target, detail) {
  const prev = db.prepare('SELECT hash FROM audit_events ORDER BY id DESC LIMIT 1').get();
  const prevHash = prev?.hash ?? 'GENESIS';
  const ts = new Date().toISOString();
  const detailJson = JSON.stringify(detail);
  const hash = createHash('sha256')
    .update(`${prevHash}|${ts}|${actor}|${action}|${target}|${detailJson}`)
    .digest('hex');
  db.prepare(
    'INSERT INTO audit_events (ts, actor, action, target, detail_json, prev_hash, hash) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(ts, actor, action, target, detailJson, prevHash, hash);
  return hash;
}

function seedUsers(db, seedPasswords) {
  const insert = db.prepare(
    'INSERT OR IGNORE INTO users (username, role, password_hash, password_salt) VALUES (?, ?, ?, ?)'
  );
  for (const role of ['admin', 'operator', 'viewer']) {
    const { salt, hash } = hashPassword(seedPasswords[role]);
    insert.run(role, role, hash, salt);
  }
}

function seedInventoryAndTransfers(db) {
  const seeded = db.prepare("SELECT value FROM meta WHERE key = 'seeded'").get();
  if (seeded) return;
  const insertStock = db.prepare(
    'INSERT INTO stock (facility_id, medicine_id, stock, history_json) VALUES (?, ?, ?, ?)'
  );
  const insertBatch = db.prepare(
    'INSERT INTO batches (batch_id, facility_id, medicine_id, qty, expiry_days) VALUES (?, ?, ?, ?, ?)'
  );
  for (const record of STOCK) {
    insertStock.run(
      record.facilityId,
      record.medicineId,
      record.stock,
      JSON.stringify(record.history)
    );
    for (const batch of record.batches) {
      insertBatch.run(
        batch.batchId,
        record.facilityId,
        record.medicineId,
        batch.qty,
        batch.expiryDays
      );
    }
  }
  const insertTransfer = db.prepare(
    `INSERT INTO transfers (id, medicine_id, medicine_name, from_facility_id, to_facility_id,
     qty, urgency, distance_km, source_batch_id, reason, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')`
  );
  for (const proposal of analyseAll().proposals) {
    insertTransfer.run(
      proposal.id,
      proposal.medicineId,
      proposal.medicineName,
      proposal.fromFacilityId,
      proposal.toFacilityId,
      proposal.qty,
      proposal.urgency,
      proposal.distanceKm,
      proposal.sourceBatchId,
      proposal.reason
    );
  }
  db.prepare("INSERT INTO meta (key, value) VALUES ('seeded', 'simulated-demo-v1')").run();
  appendAudit(db, 'system', 'SEED', 'inventory', {
    note: 'Seeded from deterministic simulated demo dataset'
  });
}

/** @param {string} dbPath @param {{ admin: string, operator: string, viewer: string }} seedPasswords @returns {import('node:sqlite').DatabaseSync} */
export function openDatabase(dbPath, seedPasswords) {
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath) || '.', { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  pruneRevokedTokens(db);
  db.exec('BEGIN IMMEDIATE');
  try {
    seedUsers(db, seedPasswords);
    seedInventoryAndTransfers(db);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return db;
}

/** Drop denylist rows whose token has expired anyway; returns rows removed. */
export function pruneRevokedTokens(db, nowSeconds = Math.floor(Date.now() / 1000)) {
  return Number(
    db.prepare('DELETE FROM revoked_tokens WHERE expires_at <= ?').run(nowSeconds).changes
  );
}

/** @param {import('node:sqlite').DatabaseSync} db @param {string} jti @param {number} [nowSeconds] @returns {boolean} */
export function isTokenRevoked(db, jti, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (typeof jti !== 'string' || jti === '') return true;
  const row = db
    .prepare('SELECT 1 FROM revoked_tokens WHERE jti = ? AND expires_at > ?')
    .get(jti, nowSeconds);
  return Boolean(row);
}

/**
 * Revoke one session token by jti until its own expiry, pruning expired
 * denylist rows in the same transaction. Audited as LOGOUT (jti only, never
 * the token itself).
 */
export function revokeToken(db, jti, expiresAt, actor, nowSeconds = Math.floor(Date.now() / 1000)) {
  db.exec('BEGIN IMMEDIATE');
  try {
    pruneRevokedTokens(db, nowSeconds);
    db.prepare(
      'INSERT OR IGNORE INTO revoked_tokens (jti, expires_at, revoked_at) VALUES (?, ?, ?)'
    ).run(jti, expiresAt, new Date().toISOString());
    appendAudit(db, actor, 'LOGOUT', actor, { jti });
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/** @param {import('node:sqlite').DatabaseSync} db @param {string} username @returns {{ username: string, role: string, password_hash: string, password_salt: string } | undefined} */
export function findUser(db, username) {
  return db
    .prepare('SELECT username, role, password_hash, password_salt FROM users WHERE username = ?')
    .get(username);
}

/** @param {import('node:sqlite').DatabaseSync} db @returns {import('../src/services/types.js').StockRecord[]} */
export function getInventory(db) {
  const stockRows = db
    .prepare(
      'SELECT facility_id, medicine_id, stock, history_json FROM stock ORDER BY facility_id, medicine_id'
    )
    .all();
  const batchRows = db
    .prepare(
      'SELECT batch_id, facility_id, medicine_id, qty, expiry_days FROM batches ORDER BY expiry_days, batch_id'
    )
    .all();
  const batchesByKey = new Map();
  for (const batch of batchRows) {
    const key = `${batch.facility_id}|${batch.medicine_id}`;
    const list = batchesByKey.get(key) ?? [];
    list.push({ batchId: batch.batch_id, qty: batch.qty, expiryDays: batch.expiry_days });
    batchesByKey.set(key, list);
  }
  return stockRows.map((row) => ({
    facilityId: row.facility_id,
    medicineId: row.medicine_id,
    stock: row.stock,
    history: JSON.parse(row.history_json),
    batches: batchesByKey.get(`${row.facility_id}|${row.medicine_id}`) ?? []
  }));
}

/** @param {import('node:sqlite').DatabaseSync} db @returns {import('../src/services/types.js').ApiTransfer[]} */
export function listTransfers(db) {
  return db
    .prepare('SELECT * FROM transfers ORDER BY id')
    .all()
    .map((row) => ({
      id: row.id,
      medicineId: row.medicine_id,
      medicineName: row.medicine_name,
      fromFacilityId: row.from_facility_id,
      toFacilityId: row.to_facility_id,
      qty: row.qty,
      urgency: row.urgency,
      distanceKm: row.distance_km,
      sourceBatchId: row.source_batch_id,
      reason: row.reason,
      status: row.status,
      decidedBy: row.decided_by,
      decidedAt: row.decided_at
    }));
}

/** @param {import('node:sqlite').DatabaseSync} db @param {number} [limit] @returns {Array<{ id: number, ts: string, actor: string, action: string, target: string, detail: unknown, prevHash: string, hash: string }>} */
export function listAudit(db, limit = 200) {
  const safeLimit = Math.min(500, Math.max(1, Math.trunc(limit) || 200));
  return db
    .prepare('SELECT * FROM audit_events ORDER BY id DESC LIMIT ?')
    .all(safeLimit)
    .map((row) => ({
      id: row.id,
      ts: row.ts,
      actor: row.actor,
      action: row.action,
      target: row.target,
      detail: JSON.parse(row.detail_json),
      prevHash: row.prev_hash,
      hash: row.hash
    }));
}

function getPendingTransfer(db, id) {
  const transfer = db.prepare('SELECT * FROM transfers WHERE id = ?').get(id);
  if (!transfer) throw new BackendError(404, 'Transfer not found');
  if (transfer.status !== 'PENDING') {
    throw new BackendError(409, `Transfer already ${transfer.status.toLowerCase()}`);
  }
  return transfer;
}

function allocateFefo(db, transfer) {
  const donor = db
    .prepare('SELECT stock FROM stock WHERE facility_id = ? AND medicine_id = ?')
    .get(transfer.from_facility_id, transfer.medicine_id);
  const receiver = db
    .prepare('SELECT stock FROM stock WHERE facility_id = ? AND medicine_id = ?')
    .get(transfer.to_facility_id, transfer.medicine_id);
  if (!donor || !receiver) throw new BackendError(422, 'Donor or receiver stock record missing');
  if (donor.stock < transfer.qty) throw new BackendError(422, 'Insufficient donor stock');
  const batches = db
    .prepare(
      'SELECT batch_id, qty, expiry_days FROM batches WHERE facility_id = ? AND medicine_id = ? AND qty > 0 ORDER BY expiry_days, batch_id'
    )
    .all(transfer.from_facility_id, transfer.medicine_id);
  const batchTotal = batches.reduce((sum, batch) => sum + batch.qty, 0);
  if (batchTotal !== donor.stock)
    throw new BackendError(422, 'Donor batch total does not match stock');
  const allocations = [];
  let remaining = transfer.qty;
  for (const batch of batches) {
    if (remaining <= 0) break;
    const qty = Math.min(remaining, batch.qty);
    allocations.push({ batchId: batch.batch_id, qty, expiryDays: batch.expiry_days });
    remaining -= qty;
  }
  if (remaining > 0) throw new BackendError(422, 'Insufficient donor batch quantity');
  return allocations;
}

function applyAllocations(db, transfer, allocations) {
  const updateBatch = db.prepare(
    'UPDATE batches SET qty = qty - ? WHERE batch_id = ? AND facility_id = ? AND medicine_id = ?'
  );
  const insertBatch = db.prepare(
    'INSERT INTO batches (batch_id, facility_id, medicine_id, qty, expiry_days) VALUES (?, ?, ?, ?, ?)'
  );
  for (const allocation of allocations) {
    updateBatch.run(
      allocation.qty,
      allocation.batchId,
      transfer.from_facility_id,
      transfer.medicine_id
    );
    let receiverBatchId = `${allocation.batchId}-TX-${transfer.id}`;
    let suffix = 2;
    while (
      db
        .prepare('SELECT 1 FROM batches WHERE batch_id = ? AND facility_id = ? AND medicine_id = ?')
        .get(receiverBatchId, transfer.to_facility_id, transfer.medicine_id)
    ) {
      receiverBatchId = `${allocation.batchId}-TX-${transfer.id}-${suffix}`;
      suffix += 1;
    }
    insertBatch.run(
      receiverBatchId,
      transfer.to_facility_id,
      transfer.medicine_id,
      allocation.qty,
      allocation.expiryDays
    );
  }
  db.prepare('UPDATE stock SET stock = stock - ? WHERE facility_id = ? AND medicine_id = ?').run(
    transfer.qty,
    transfer.from_facility_id,
    transfer.medicine_id
  );
  db.prepare('UPDATE stock SET stock = stock + ? WHERE facility_id = ? AND medicine_id = ?').run(
    transfer.qty,
    transfer.to_facility_id,
    transfer.medicine_id
  );
}

/** @param {import('node:sqlite').DatabaseSync} db @param {string} id @param {string} actor @returns {import('../src/services/types.js').ApiTransferDecisionResult} */
export function approveTransfer(db, id, actor) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const transfer = getPendingTransfer(db, id);
    const allocations = allocateFefo(db, transfer);
    applyAllocations(db, transfer, allocations);
    const decidedAt = new Date().toISOString();
    db.prepare(
      "UPDATE transfers SET status = 'APPROVED', decided_by = ?, decided_at = ? WHERE id = ?"
    ).run(actor, decidedAt, id);
    const auditHash = appendAudit(db, actor, 'TRANSFER_APPROVED', id, {
      qty: transfer.qty,
      medicineId: transfer.medicine_id,
      fromFacilityId: transfer.from_facility_id,
      toFacilityId: transfer.to_facility_id,
      allocations
    });
    db.exec('COMMIT');
    return { id, status: 'APPROVED', allocations, auditHash };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/** @param {import('node:sqlite').DatabaseSync} db @param {string} id @param {string} actor @returns {import('../src/services/types.js').ApiTransferDecisionResult} */
export function denyTransfer(db, id, actor) {
  db.exec('BEGIN IMMEDIATE');
  try {
    getPendingTransfer(db, id);
    const decidedAt = new Date().toISOString();
    db.prepare(
      "UPDATE transfers SET status = 'DENIED', decided_by = ?, decided_at = ? WHERE id = ?"
    ).run(actor, decidedAt, id);
    const auditHash = appendAudit(db, actor, 'TRANSFER_DENIED', id, {});
    db.exec('COMMIT');
    return { id, status: 'DENIED', auditHash };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
