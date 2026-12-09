/**
 * @file audit.js
 * Audit log — every engine decision is recorded with a SHA-256 hash chained
 * to the previous entry (hash = sha256(prevHash + entry fields)), exactly
 * like AURA's audit trail. "Verify chain" recomputes every hash and reports
 * whether the chain is intact.
 */
import { sha256 } from '../utils/crypto.js';

export const GENESIS_HASH = '0'.repeat(64);

/**
 * @param {string} prevHash
 * @param {import('./types.js').AuditEntryFields} fields
 * @returns {string}
 */
export function hashEntry(prevHash, fields) {
  return sha256(prevHash + JSON.stringify(fields));
}

/**
 * @param {string} prevHash
 * @param {import('./types.js').AuditEntryFields} fields
 * @returns {import('./types.js').AuditEntry}
 */
export function createEntry(prevHash, { id, ts, actor, action, target, type }) {
  const fields = { id, ts, actor, action, target, type };
  const hash = hashEntry(prevHash, fields);
  return { ...fields, prevHash, hash };
}

/**
 * @param {import('./types.js').AuditEntry[]} log
 * @param {import('./types.js').AuditEntryFields} fields
 * @returns {import('./types.js').AuditEntry[]}
 */
export function appendEntry(log, fields) {
  const previousEntry = log[log.length - 1];
  const prev = previousEntry ? previousEntry.hash : GENESIS_HASH;
  return [...log, createEntry(prev, fields)];
}

/**
 * @param {import('./types.js').AuditEntry[]} log
 * @returns {import('./types.js').AuditVerification}
 */
export function verifyChain(log) {
  let prev = GENESIS_HASH;
  for (let i = 0; i < log.length; i++) {
    const e = log[i];
    if (!e) return { intact: false, brokenIndex: i, reason: 'Audit entry is missing.' };
    if (e.prevHash !== prev) {
      return {
        intact: false,
        brokenIndex: i,
        reason: `Entry ${e.id}: prevHash does not match the previous entry's hash.`
      };
    }
    const recomputed = hashEntry(prev, {
      id: e.id,
      ts: e.ts,
      actor: e.actor,
      action: e.action,
      target: e.target,
      type: e.type
    });
    if (recomputed !== e.hash) {
      return {
        intact: false,
        brokenIndex: i,
        reason: `Entry ${e.id}: stored hash does not match recomputed hash.`
      };
    }
    prev = e.hash;
  }
  return { intact: true, brokenIndex: -1, reason: null };
}

// Deterministic timestamps: base 2026-12-07 06:00 UTC, one minute per entry,
// so the seeded log is identical on every load.
const BASE_TS = Date.UTC(2026, 11, 7, 6, 0, 0);

/**
 * @param {{ stockouts: import('./types.js').StockoutRow[], proposals: import('./types.js').ProposalRow[], procurement: import('./types.js').ProcurementRow[] }} input
 * @returns {import('./types.js').AuditEntry[]}
 */
export function buildInitialLog({ stockouts, proposals, procurement }) {
  /** @type {import('./types.js').AuditEntry[]} */
  let log = [];
  let n = 0;
  const nextId = () => `MS-${String(++n).padStart(4, '0')}`;
  const nextTs = () => BASE_TS + (n - 1) * 60000;

  log = appendEntry(log, {
    id: nextId(),
    ts: nextTs(),
    actor: 'System',
    action: 'Engine initialised — MediStock supply intelligence v1.0 (simulated data)',
    target: 'All facilities',
    type: 'system'
  });
  log = appendEntry(log, {
    id: nextId(),
    ts: nextTs(),
    actor: 'System',
    action: `Inventory snapshot loaded — ${new Set(stockouts.map((row) => row.facilityId)).size} facilities, ${new Set(stockouts.map((row) => row.medicineId)).size} medicines, ${stockouts.length} stock records`,
    target: 'Inventory',
    type: 'system'
  });

  for (const s of stockouts.filter((r) => r.band === 'CRITICAL')) {
    log = appendEntry(log, {
      id: nextId(),
      ts: nextTs(),
      actor: 'AI Engine',
      action: `Predicted stockout: ${s.medicineName} at ${s.facilityName} in ${s.days.toFixed(1)} days (${s.band})`,
      target: `${s.medicineName} @ ${s.facilityName}`,
      type: 'agent'
    });
  }

  for (const p of proposals) {
    log = appendEntry(log, {
      id: nextId(),
      ts: nextTs(),
      actor: 'AI Engine',
      action: `Proposed transfer ${p.id}: ${p.qty} units of ${p.medicineName} from ${p.fromFacilityName} to ${p.toFacilityName} (${p.urgency})`,
      target: `${p.medicineName} @ ${p.toFacilityName}`,
      type: 'agent'
    });
  }

  for (const p of procurement.filter((r) => r.arrivesAfterStockout)) {
    log = appendEntry(log, {
      id: nextId(),
      ts: nextTs(),
      actor: 'AI Engine',
      action: `Late-arrival warning: ${p.medicineName} order for ${p.facilityName} arrives ${p.arrivalDate}, after stockout ${p.stockoutDate}`,
      target: `${p.medicineName} @ ${p.facilityName}`,
      type: 'agent'
    });
  }

  return log;
}
