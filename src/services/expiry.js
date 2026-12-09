/**
 * @file expiry.js
 * Medicine Expiry Intelligence — pure functions over the inventory data.
 * A batch is at risk when the facility cannot consume it before it expires:
 *   at-risk qty = batch qty - (avg daily consumption x days until expiry)
 * Wastage value = at-risk qty x unit cost.
 */
import { mean, addDays, SIM_DATE } from './core.js';
import { ENGINE_POLICY } from '../constants/policy.js';
import { facilityById, medicineById } from '../data/index.js';

/**
 * Index shortage rows by medicine once, preserving stockout order.
 * @param {import('./types.js').StockoutRow[]} stockouts
 * @returns {Map<string, import('./types.js').StockoutRow[]>}
 */
function buildShortageIndex(stockouts) {
  /** @type {Map<string, import('./types.js').StockoutRow[]>} */
  const shortagesByMedicine = new Map();
  for (const row of Array.isArray(stockouts) ? stockouts : []) {
    if (row.band !== 'CRITICAL' && row.band !== 'HIGH') continue;
    const existing = shortagesByMedicine.get(row.medicineId);
    if (existing) existing.push(row);
    else shortagesByMedicine.set(row.medicineId, [row]);
  }
  return shortagesByMedicine;
}

/**
 * @param {{ atRiskQty: number, expiryDays: number, qty: number, projectedConsumption: number, facilityName: string, medicineName: string, shortage: import('./types.js').StockoutRow | undefined }} input
 * @returns {{ action: import('./types.js').ExpiryAction, reason: string }}
 */
function describeExpiryAction(input) {
  const { atRiskQty, expiryDays, qty, projectedConsumption, facilityName, medicineName, shortage } =
    input;
  if (atRiskQty > 0 && shortage) {
    return {
      action: 'Redistribute',
      reason: `${atRiskQty} units will expire before ${facilityName} can use them, and ${shortage.facilityName} is short of ${medicineName} — move the stock instead of wasting it.`
    };
  }
  if (atRiskQty > 0) {
    return {
      action: 'Use first (FEFO)',
      reason: `${atRiskQty} units risk expiry in ${expiryDays} days. Dispense this batch first and hold new receipts behind it.`
    };
  }
  return {
    action: 'No action',
    reason: `Projected consumption of ${Math.round(projectedConsumption)} units covers the ${qty}-unit batch before it expires in ${expiryDays} days.`
  };
}

/**
 * @param {import('./types.js').StockRecord[]} stock
 * @param {import('./types.js').StockoutRow[]} stockouts
 * @returns {import('./types.js').ExpiryRow[]}
 */
export function analyseExpiry(stock, stockouts) {
  /** @type {import('./types.js').ExpiryRow[]} */
  const rows = [];
  const shortagesByMedicine = buildShortageIndex(stockouts);
  for (const s of Array.isArray(stock) ? stock : []) {
    const avgDaily = mean(Array.isArray(s.history) ? s.history : []);
    const med = medicineById(s.medicineId);
    const fac = facilityById(s.facilityId);
    if (!fac || !med) continue; // every stock row references a known facility + medicine
    for (const b of Array.isArray(s.batches) ? s.batches : []) {
      if (!Number.isFinite(b.expiryDays) || b.expiryDays > ENGINE_POLICY.expiryWindowDays) continue;
      // Defensive: a bad record never produces a negative at-risk quantity.
      const qty = Math.max(0, b.qty);
      const expiryDays = Math.max(0, b.expiryDays);
      const projectedConsumption = avgDaily * expiryDays;
      const atRiskQty = Math.max(0, Math.round((qty - projectedConsumption) * 100) / 100);
      const wastageValue = Math.round(atRiskQty * med.unitCost * 100) / 100;
      // Is there a facility facing a shortage of this same medicine?
      const shortage = (shortagesByMedicine.get(s.medicineId) ?? []).find(
        (r) => r.facilityId !== s.facilityId
      );
      const { action, reason } = describeExpiryAction({
        atRiskQty,
        expiryDays,
        qty,
        projectedConsumption,
        facilityName: fac.name,
        medicineName: med.name,
        shortage
      });
      rows.push({
        facilityId: s.facilityId,
        medicineId: s.medicineId,
        facilityName: fac.name,
        medicineName: med.name,
        batchId: b.batchId,
        qty,
        expiryDays,
        expiryDate: addDays(SIM_DATE, expiryDays),
        projectedConsumption: Math.round(projectedConsumption * 100) / 100,
        atRiskQty,
        wastageValue,
        action,
        reason,
        shortageFacilityName: shortage ? shortage.facilityName : null
      });
    }
  }
  // Soonest expiry first.
  rows.sort((a, b) => a.expiryDays - b.expiryDays);
  return rows;
}
