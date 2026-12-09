/**
 * @file transactions.js
 * Inventory transaction engine — atomic, idempotent transfer execution.
 *
 * Execution never mutates the caller's inventory. It validates the whole
 * transaction first, applies FEFO batch allocation to a deep clone, checks
 * the post-conditions (batch totals, non-negative stock), and only then
 * returns the new inventory. Any failure returns the original inventory
 * reference unchanged, so a failed approval cannot partially move stock.
 * All data is simulated demo data.
 */

/**
 * Deep-clone plain inventory data. structuredClone is available in modern
 * browsers and Node 20+; the JSON fallback keeps older jsdom-like hosts safe
 * for this plain-data shape (numbers, strings, arrays, objects only).
 * @template T
 * @param {T} value
 * @returns {T}
 */
export function cloneInventory(value) {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}

/**
 * Stable identity of a transfer for duplicate detection across recalculated
 * proposal lists (ids can be renumbered when intelligence recalculates).
 * @param {import('./types.js').ProposalRow} proposal
 * @returns {string}
 */
export function proposalSignature(proposal) {
  return [
    proposal?.medicineId ?? '',
    proposal?.fromFacilityId ?? '',
    proposal?.toFacilityId ?? '',
    proposal?.qty ?? ''
  ].join('|');
}

/**
 * @param {import('./types.js').StockRecord[]} stock
 * @param {string} facilityId
 * @param {string} medicineId
 * @returns {import('./types.js').StockRecord | undefined}
 */
function findRecord(stock, facilityId, medicineId) {
  return stock.find((r) => r.facilityId === facilityId && r.medicineId === medicineId);
}

/**
 * @param {string} code
 * @param {string} error
 * @param {import('./types.js').StockRecord[]} stock
 * @returns {import('./types.js').TransferResult}
 */
function failure(code, error, stock) {
  return { ok: false, code, error, stock, allocations: [], audit: null };
}

/**
 * @param {import('./types.js').StockRecord} record
 * @returns {number}
 */
function batchTotal(record) {
  return (Array.isArray(record.batches) ? record.batches : []).reduce(
    (sum, batch) => sum + (Number.isFinite(batch.qty) ? batch.qty : 0),
    0
  );
}

/**
 * @param {string} code
 * @param {string} error
 * @returns {{ ok: false, code: string, error: string }}
 */
function bad(code, error) {
  return { ok: false, code, error };
}

/**
 * @param {import('./types.js').StockRecord[]} stock
 * @param {import('./types.js').ProposalRow} proposal
 * @param {string[]} executedIds
 * @returns {{ ok: false, code: string, error: string } | null}
 */
function proposalIdentityError(stock, proposal, executedIds) {
  if (!Array.isArray(stock)) return bad('INVALID_INVENTORY', 'Invalid inventory.');
  if (!proposal || typeof proposal !== 'object')
    return bad('INVALID_PROPOSAL', 'Missing proposal.');
  if (typeof proposal.id !== 'string' || !proposal.id) {
    return bad('INVALID_PROPOSAL', 'Proposal has no id.');
  }
  const executed = new Set(Array.isArray(executedIds) ? executedIds : []);
  if (executed.has(proposal.id) || executed.has(proposalSignature(proposal))) {
    return bad('DUPLICATE_EXECUTION', `Transfer ${proposal.id} already executed.`);
  }
  return null;
}

/**
 * @param {import('./types.js').ProposalRow} proposal
 * @returns {{ ok: false, code: string, error: string } | null}
 */
function proposalStateError(proposal) {
  if (proposal.status !== 'PENDING') {
    return bad('NOT_PENDING', `Transfer ${proposal.id} is not PENDING.`);
  }
  if (!Number.isInteger(proposal.qty) || proposal.qty <= 0) {
    return bad('INVALID_QUANTITY', 'Quantity must be a positive whole number.');
  }
  if (proposal.fromFacilityId === proposal.toFacilityId) {
    return bad('SAME_FACILITY', 'Donor and receiver must differ.');
  }
  return null;
}

/**
 * @param {import('./types.js').InventoryBatch} batch
 * @returns {boolean}
 */
function isInvalidBatch(batch) {
  return (
    typeof batch.batchId !== 'string' ||
    !Number.isFinite(batch.qty) ||
    batch.qty < 0 ||
    !Number.isFinite(batch.expiryDays) ||
    batch.expiryDays < 0
  );
}

/**
 * @param {import('./types.js').StockRecord} donor
 * @param {import('./types.js').ProposalRow} proposal
 * @returns {{ ok: false, code: string, error: string } | null}
 */
function donorStockError(donor, proposal) {
  if (!Number.isFinite(donor.stock) || donor.stock < proposal.qty) {
    return bad('INSUFFICIENT_STOCK', `Donor has ${donor.stock} units, needs ${proposal.qty}.`);
  }
  const batches = Array.isArray(donor.batches) ? donor.batches : [];
  if (batches.some(isInvalidBatch)) {
    return bad('INVALID_BATCH', 'Donor contains an invalid batch.');
  }
  if (batchTotal(donor) < proposal.qty) {
    return bad('INSUFFICIENT_BATCH_STOCK', 'Batch stock insufficient.');
  }
  return null;
}

/**
 * Validate a proposal against an inventory snapshot without mutating it.
 * @param {import('./types.js').StockRecord[]} stock
 * @param {import('./types.js').ProposalRow} proposal
 * @param {string[]} [executedIds] proposal ids/signatures already executed
 * @returns {{ ok: true } | { ok: false, code: string, error: string }}
 */
export function validateTransfer(stock, proposal, executedIds = []) {
  const identityError = proposalIdentityError(stock, proposal, executedIds);
  if (identityError) return identityError;
  const stateError = proposalStateError(proposal);
  if (stateError) return stateError;
  const find = (/** @type {string} */ facilityId) =>
    findRecord(stock, facilityId, proposal.medicineId);
  const donor = find(proposal.fromFacilityId);
  if (!donor) return bad('DONOR_NOT_FOUND', 'Donor record not found.');
  if (!find(proposal.toFacilityId)) return bad('RECEIVER_NOT_FOUND', 'Receiver record not found.');
  return donorStockError(donor, proposal) ?? { ok: true };
}

/**
 * @param {import('./types.js').StockRecord[]} stock
 * @returns {Set<string>}
 */
function existingBatchIdsOf(stock) {
  return new Set(
    stock.flatMap((r) => (Array.isArray(r.batches) ? r.batches.map((b) => b.batchId) : []))
  );
}

/**
 * @param {import('./types.js').StockRecord} donor
 * @param {import('./types.js').StockRecord} receiver
 * @param {import('./types.js').ProposalRow} proposal
 * @param {Set<string>} existingBatchIds
 * @returns {{ allocations: import('./types.js').TransferAllocation[], remaining: number }}
 */
function allocateFefo(donor, receiver, proposal, existingBatchIds) {
  /** @type {import('./types.js').TransferAllocation[]} */
  const allocations = [];
  let remaining = proposal.qty;
  const fefo = [...donor.batches].sort(
    (a, b) => a.expiryDays - b.expiryDays || a.batchId.localeCompare(b.batchId)
  );
  for (const batch of fefo) {
    if (remaining <= 0) break;
    if (batch.qty <= 0) continue;
    const moved = Math.min(batch.qty, remaining);
    let receiverBatchId = `${batch.batchId}-TX-${proposal.id}`;
    let suffix = 2;
    while (existingBatchIds.has(receiverBatchId)) {
      receiverBatchId = `${batch.batchId}-TX-${proposal.id}-${suffix}`;
      suffix += 1;
    }
    existingBatchIds.add(receiverBatchId);
    allocations.push({
      sourceBatchId: batch.batchId,
      receiverBatchId,
      qty: moved,
      expiryDays: batch.expiryDays
    });
    batch.qty -= moved;
    receiver.batches.push({ batchId: receiverBatchId, qty: moved, expiryDays: batch.expiryDays });
    remaining -= moved;
  }
  return { allocations, remaining };
}

/**
 * @param {import('./types.js').StockRecord} donor
 * @param {import('./types.js').StockRecord} receiver
 * @param {import('./types.js').StockRecord[]} stock
 * @returns {import('./types.js').TransferResult | null}
 */
function postConditionFailure(donor, receiver, stock) {
  // Post-conditions: no negative inventory, batch totals still equal stock.
  for (const record of [donor, receiver]) {
    if (record.stock < 0 || record.batches.some((b) => b.qty < 0)) {
      return failure('NEGATIVE_INVENTORY', 'Negative inventory blocked.', stock);
    }
    if (batchTotal(record) !== record.stock) {
      return failure('BATCH_TOTAL_MISMATCH', 'Batch totals mismatch.', stock);
    }
  }
  return null;
}

/**
 * Execute one approved transfer atomically on a cloned inventory.
 * FEFO: earliest-expiring donor batches move first, preserving each batch's
 * expiry. Receiver batch ids are derived from the source batch + proposal id
 * and de-duplicated, so batch ids stay unique across the dataset.
 * @param {{ stock: import('./types.js').StockRecord[], proposal: import('./types.js').ProposalRow, executedIds?: string[] }} input
 * @returns {import('./types.js').TransferResult}
 */
export function executeTransfer({ stock, proposal, executedIds = [] }) {
  const validation = validateTransfer(stock, proposal, executedIds);
  if (!validation.ok) return failure(validation.code, validation.error, stock);

  const next = cloneInventory(stock);
  const donor = findRecord(next, proposal.fromFacilityId, proposal.medicineId);
  const receiver = findRecord(next, proposal.toFacilityId, proposal.medicineId);
  if (!donor || !receiver) return failure('NOT_FOUND', 'Stock record disappeared.', stock);

  const { allocations, remaining } = allocateFefo(
    donor,
    receiver,
    proposal,
    existingBatchIdsOf(next)
  );
  if (remaining !== 0) {
    return failure(
      'INSUFFICIENT_BATCH_STOCK',
      'Batch allocation did not cover the transfer.',
      stock
    );
  }
  donor.batches = donor.batches.filter((b) => b.qty > 0);
  donor.stock -= proposal.qty;
  receiver.stock += proposal.qty;

  const postFailure = postConditionFailure(donor, receiver, stock);
  if (postFailure) return postFailure;

  return {
    ok: true,
    code: 'EXECUTED',
    error: null,
    stock: next,
    proposal: { ...proposal, status: 'APPROVED' },
    allocations,
    executedIds: [...executedIds, proposal.id, proposalSignature(proposal)],
    audit: {
      actor: 'Pharmacist (Authorised)',
      action:
        `Approved transfer ${proposal.id}: ${proposal.qty} units of ${proposal.medicineName} ` +
        `from ${proposal.fromFacilityName} to ${proposal.toFacilityName}`,
      target: `${proposal.medicineName} @ ${proposal.toFacilityName}`,
      type: 'human'
    }
  };
}

/**
 * Execute several transfers sequentially (used by scenario simulation).
 * Each transfer is atomic; failures are collected and do not stop later
 * independent transfers, matching a queue of approved proposals.
 * @param {import('./types.js').StockRecord[]} stock
 * @param {import('./types.js').ProposalRow[]} proposals
 * @returns {{ stock: import('./types.js').StockRecord[], applied: string[], failed: { id: string, code: string, error: string }[], executedIds: string[] }}
 */
export function executeTransfers(stock, proposals) {
  let current = stock;
  /** @type {string[]} */
  let executedIds = [];
  /** @type {string[]} */
  const applied = [];
  /** @type {{ id: string, code: string, error: string }[]} */
  const failed = [];
  for (const proposal of Array.isArray(proposals) ? proposals : []) {
    const result = executeTransfer({ stock: current, proposal, executedIds });
    if (result.ok) {
      current = result.stock;
      executedIds = result.executedIds ?? executedIds;
      applied.push(proposal.id);
    } else {
      failed.push({ id: proposal?.id ?? 'unknown', code: result.code, error: result.error ?? '' });
    }
  }
  return { stock: current, applied, failed, executedIds };
}
