/**
 * @file expiry.js
 * Medicine Expiry Intelligence — pure functions over the inventory data.
 * A batch is at risk when the facility cannot consume it before it expires:
 *   at-risk qty = batch qty - (avg daily consumption x days until expiry)
 * Wastage value = at-risk qty x unit cost.
 */
import { mean, addDays, SIM_DATE } from './core.js';
import { facilityById, medicineById } from '../data/index.js';

export function analyseExpiry(stock, stockouts) {
  const rows = [];
  for (const s of stock) {
    const avgDaily = mean(s.history);
    const med = medicineById(s.medicineId);
    const fac = facilityById(s.facilityId);
    if (!fac || !med) continue; // every stock row references a known facility + medicine
    for (const b of s.batches) {
      if (b.expiryDays > 30) continue;
      // Defensive: a bad record never produces a negative at-risk quantity.
      const qty = Math.max(0, b.qty);
      const expiryDays = Math.max(0, b.expiryDays);
      const projectedConsumption = avgDaily * expiryDays;
      const atRiskQty = Math.max(0, Math.round((qty - projectedConsumption) * 100) / 100);
      const wastageValue = Math.round(atRiskQty * med.unitCost * 100) / 100;
      // Is there a facility facing a shortage of this same medicine?
      const shortage = stockouts.find(
        (r) =>
          r.medicineId === s.medicineId &&
          r.facilityId !== s.facilityId &&
          (r.band === 'CRITICAL' || r.band === 'HIGH')
      );
      let action;
      let reason;
      if (atRiskQty > 0 && shortage) {
        action = 'Redistribute';
        reason = `${atRiskQty} units will expire before ${fac.name} can use them, and ${shortage.facilityName} is short of ${med.name} — move the stock instead of wasting it.`;
      } else if (atRiskQty > 0) {
        action = 'Use first (FEFO)';
        reason = `${atRiskQty} units risk expiry in ${expiryDays} days. Dispense this batch first and hold new receipts behind it.`;
      } else {
        action = 'No action';
        reason = `Projected consumption of ${Math.round(projectedConsumption)} units covers the ${qty}-unit batch before it expires in ${expiryDays} days.`;
      }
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
