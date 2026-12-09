/**
 * @file redistribution.js
 * Smart Resource Redistribution — pure functions over the inventory data.
 * For each predicted shortage, find facilities holding surplus of the same
 * medicine (more than the donor buffer of their own consumption), prefer the
 * earliest-expiring surplus batch, then the nearest facility.
 *   transfer qty = min(shortage need, surplus above the donor buffer)
 *   need = (lead time + procurement buffer) x avg daily consumption - stock
 */
import { mean, daysToStockout, haversineKm, transportHours } from './core.js';
import { ENGINE_POLICY } from '../constants/policy.js';
import { facilityById, medicineById } from '../data/index.js';

/**
 * @typedef {object} DonorCandidate
 * @property {string} facilityId
 * @property {string} facilityName
 * @property {number} surplusQty
 * @property {number} earliestExpiryDays
 * @property {string} sourceBatchId
 * @property {number} lat
 * @property {number} lng
 */

/**
 * Build donor candidates once, grouped by medicine. This avoids rescanning
 * every stock record and recomputing every donor average for each shortage.
 * Candidate order follows the input stock order, preserving tie behaviour.
 * @param {import('./types.js').StockRecord[]} stock
 * @returns {Map<string, DonorCandidate[]>}
 */
function buildDonorIndex(stock) {
  /** @type {Map<string, DonorCandidate[]>} */
  const donorsByMedicine = new Map();

  for (const record of Array.isArray(stock) ? stock : []) {
    const candidate = donorCandidate(record);
    if (!candidate) continue;
    const existing = donorsByMedicine.get(record.medicineId);
    if (existing) existing.push(candidate);
    else donorsByMedicine.set(record.medicineId, [candidate]);
  }

  return donorsByMedicine;
}

/**
 * @param {import('./types.js').InventoryBatch[]} batches
 * @returns {import('./types.js').InventoryBatch | undefined}
 */
function earliestBatchOf(batches) {
  let earliestBatch = batches[0];
  for (const batch of batches) {
    if (earliestBatch && batch.expiryDays < earliestBatch.expiryDays) earliestBatch = batch;
  }
  return earliestBatch;
}

/**
 * @param {import('./types.js').StockRecord} record
 * @returns {DonorCandidate | null}
 */
function donorCandidate(record) {
  const avgDaily = mean(Array.isArray(record.history) ? record.history : []);
  const days = daysToStockout(record.stock, avgDaily);
  if (days <= ENGINE_POLICY.donorBufferDays) return null;

  const surplusQty = Math.floor(record.stock - ENGINE_POLICY.donorBufferDays * avgDaily);
  if (surplusQty <= 0) return null;

  const facility = facilityById(record.facilityId);
  const batches = Array.isArray(record.batches) ? record.batches : [];
  if (!facility || batches.length === 0) return null;

  const earliestBatch = earliestBatchOf(batches);
  if (!earliestBatch) return null;
  return {
    facilityId: record.facilityId,
    facilityName: facility.name,
    surplusQty,
    earliestExpiryDays: earliestBatch.expiryDays,
    sourceBatchId: earliestBatch.batchId,
    lat: facility.lat,
    lng: facility.lng
  };
}

/**
 * Feasible donors first (arrival before the destination stockout), then
 * earliest-expiring surplus (FEFO), then nearest facility. A late donor is
 * chosen only when no feasible alternative exists, and is then labelled
 * LATE on the proposal rather than silently presented as timely.
 * @param {DonorCandidate[]} donors
 * @param {import('./types.js').StockoutRow} shortage
 * @param {{ lat: number, lng: number }} destination
 * @returns {(DonorCandidate & { distanceKm: number, arrivalMarginHours: number }) | undefined}
 */
function bestDonor(donors, shortage, destination) {
  const candidates = donors
    .filter((candidate) => candidate.facilityId !== shortage.facilityId)
    .map((candidate) => {
      const distanceKm = Math.round(
        haversineKm(destination.lat, destination.lng, candidate.lat, candidate.lng)
      );
      return {
        ...candidate,
        distanceKm,
        arrivalMarginHours: Math.round((shortage.days * 24 - transportHours(distanceKm)) * 10) / 10
      };
    });
  candidates.sort(
    (a, b) =>
      Number(b.arrivalMarginHours > 0) - Number(a.arrivalMarginHours > 0) ||
      a.earliestExpiryDays - b.earliestExpiryDays ||
      a.distanceKm - b.distanceKm
  );
  return candidates[0];
}

/**
 * @param {import('./types.js').StockoutRow} shortage
 * @param {import('./types.js').Medicine} medicine
 * @param {number} leadDelta
 * @returns {number}
 */
function shortageNeed(shortage, medicine, leadDelta) {
  return Math.floor(
    (Math.max(0, medicine.leadTimeDays + leadDelta) + ENGINE_POLICY.procurementBufferDays) *
      shortage.avgDaily -
      shortage.stock
  );
}

/**
 * @param {import('./types.js').StockoutRow} shortage
 * @param {number} qty
 * @returns {number}
 */
function destinationDaysAfterTransfer(shortage, qty) {
  return shortage.avgDaily > 0 ? (shortage.stock + qty) / shortage.avgDaily : shortage.days;
}

/**
 * @param {import('./types.js').Facility} destination
 * @param {import('./types.js').Medicine} medicine
 * @param {import('./types.js').StockoutRow} shortage
 * @param {DonorCandidate & { distanceKm: number, arrivalMarginHours: number }} best
 * @param {number} qty
 * @param {number} travelHours
 * @param {number} destinationDaysAfter
 * @param {'FEASIBLE' | 'LATE'} feasibility
 * @returns {string}
 */
function proposalReason(
  destination,
  medicine,
  shortage,
  best,
  qty,
  travelHours,
  destinationDaysAfter,
  feasibility
) {
  return (
    `${destination.name} consumes ${shortage.avgDaily.toFixed(2)}/day of ${medicine.name} and has ${shortage.stock} units left — ` +
    `runs out in ${shortage.days.toFixed(1)} days. ${best.facilityName} holds surplus stock (${best.surplusQty} units above its ${ENGINE_POLICY.donorBufferDays}-day buffer), ` +
    `including batch ${best.sourceBatchId} expiring in ${best.earliestExpiryDays} days. ` +
    `Transfer ${qty} units over ${best.distanceKm} km (about ${travelHours} h transport); ` +
    `cover rises to ${destinationDaysAfter.toFixed(1)} days.` +
    (feasibility === 'LATE'
      ? ` Late alternative: arrives ${Math.abs(best.arrivalMarginHours)} h after stockout.`
      : ` Arrives ${best.arrivalMarginHours} h before stockout.`)
  );
}

/**
 * @param {import('./types.js').StockoutRow} shortage
 * @param {Map<string, DonorCandidate[]>} donorsByMedicine
 * @param {number} leadDelta
 * @param {number} nextNumber
 * @returns {import('./types.js').ProposalRow | null}
 */
function proposalForShortage(shortage, donorsByMedicine, leadDelta, nextNumber) {
  const medicine = medicineById(shortage.medicineId);
  const destination = facilityById(shortage.facilityId);
  if (!medicine || !destination) return null;

  const need = shortageNeed(shortage, medicine, leadDelta);
  if (need <= 0) return null;

  const best = bestDonor(donorsByMedicine.get(shortage.medicineId) ?? [], shortage, destination);
  if (!best) return null;

  const qty = Math.min(need, best.surplusQty);
  if (qty <= 0) return null;
  const travelHours = transportHours(best.distanceKm);
  const feasibility = best.arrivalMarginHours > 0 ? 'FEASIBLE' : 'LATE';
  const destinationDaysAfter = destinationDaysAfterTransfer(shortage, qty);
  const reason = proposalReason(
    destination,
    medicine,
    shortage,
    best,
    qty,
    travelHours,
    destinationDaysAfter,
    feasibility
  );

  return {
    id: `TRF-${String(nextNumber).padStart(3, '0')}`,
    medicineId: shortage.medicineId,
    medicineName: medicine.name,
    fromFacilityId: best.facilityId,
    fromFacilityName: best.facilityName,
    toFacilityId: shortage.facilityId,
    toFacilityName: destination.name,
    qty,
    urgency: shortage.band,
    distanceKm: best.distanceKm,
    sourceBatchId: best.sourceBatchId,
    sourceExpiryDays: best.earliestExpiryDays,
    daysToStockout: shortage.days,
    transportHours: travelHours,
    arrivesBeforeStockout: feasibility === 'FEASIBLE',
    feasibility,
    arrivalMarginHours: best.arrivalMarginHours,
    destinationDaysAfter: Math.round(destinationDaysAfter * 10) / 10,
    safetyStock: shortage.safetyStock ?? 0,
    reorderPoint: shortage.reorderPoint ?? 0,
    status: 'PENDING',
    reason
  };
}

/**
 * Proposals still awaiting a decision, in their existing order. Single
 * definition of "pending" for services/hooks so the status literal and
 * filter are not re-implemented at every call site.
 * @param {import('./types.js').ProposalRow[]} proposals
 * @returns {import('./types.js').ProposalRow[]}
 */
export function pendingProposals(proposals) {
  return proposals.filter((proposal) => proposal.status === 'PENDING');
}

/**
 * @param {import('./types.js').StockRecord[]} stock
 * @param {import('./types.js').StockoutRow[]} stockouts
 * @param {number} [leadTimeDeltaDays] scenario-only shipment delay / emergency lead-time change
 * @returns {import('./types.js').ProposalRow[]}
 */
export function matchRedistribution(stock, stockouts, leadTimeDeltaDays = 0) {
  const leadDelta = Number.isFinite(leadTimeDeltaDays) ? Math.trunc(leadTimeDeltaDays) : 0;
  /** @type {import('./types.js').ProposalRow[]} */
  const proposals = [];
  const donorsByMedicine = buildDonorIndex(stock);
  let n = 0;
  const shortages = (Array.isArray(stockouts) ? stockouts : []).filter(
    (row) => row.band === 'CRITICAL' || row.band === 'HIGH'
  );

  for (const shortage of shortages) {
    const proposal = proposalForShortage(shortage, donorsByMedicine, leadDelta, n + 1);
    if (proposal) {
      n += 1;
      proposals.push(proposal);
    }
  }

  return proposals;
}
