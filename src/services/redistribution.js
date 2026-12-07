/**
 * @file redistribution.js
 * Smart Resource Redistribution — pure functions over the inventory data.
 * For each predicted shortage, find facilities holding surplus of the same
 * medicine (more than 30 days of their own consumption), prefer the
 * earliest-expiring surplus batch, then the nearest facility.
 *   transfer qty = min(shortage need, surplus above the 30-day buffer)
 *   need = (lead time + 14 days buffer) x avg daily consumption - current stock
 */
import { mean, daysToStockout, haversineKm } from './core.js';
import { facilityById, medicineById } from '../data/index.js';

export function matchRedistribution(stock, stockouts) {
  const proposals = [];
  let n = 0;
  const shortages = stockouts.filter((r) => r.band === 'CRITICAL' || r.band === 'HIGH');
  for (const s of shortages) {
    const med = medicineById(s.medicineId);
    const toFac = facilityById(s.facilityId);
    if (!med || !toFac) continue; // every stockout references a known facility + medicine
    const need = Math.floor((med.leadTimeDays + 14) * s.avgDaily - s.stock);
    if (need <= 0) continue;

    const candidates = [];
    for (const other of stock) {
      if (other.medicineId !== s.medicineId || other.facilityId === s.facilityId) continue;
      const otherAvg = mean(other.history);
      const otherDays = daysToStockout(other.stock, otherAvg);
      if (otherDays <= 30) continue; // not surplus — it needs its own stock
      const surplusQty = Math.floor(other.stock - 30 * otherAvg);
      if (surplusQty <= 0) continue;
      const otherFac = facilityById(other.facilityId);
      if (!otherFac) continue; // every stock row references a known facility
      const earliestBatch = other.batches.reduce((a, b) => (b.expiryDays < a.expiryDays ? b : a));
      candidates.push({
        facilityId: other.facilityId,
        facilityName: otherFac.name,
        surplusQty,
        earliestExpiryDays: earliestBatch.expiryDays,
        sourceBatchId: earliestBatch.batchId,
        distanceKm: Math.round(haversineKm(toFac.lat, toFac.lng, otherFac.lat, otherFac.lng))
      });
    }
    if (!candidates.length) continue;
    // Earliest-expiring surplus first, then nearest.
    candidates.sort(
      (a, b) => a.earliestExpiryDays - b.earliestExpiryDays || a.distanceKm - b.distanceKm
    );
    const best = candidates[0];
    const qty = Math.min(need, best.surplusQty);
    if (qty <= 0) continue;
    n += 1;
    const reason =
      `${toFac.name} consumes ${s.avgDaily.toFixed(2)}/day of ${med.name} and has ${s.stock} units left — ` +
      `runs out in ${s.days.toFixed(1)} days. ${best.facilityName} holds surplus stock (${best.surplusQty} units above its 30-day buffer), ` +
      `including batch ${best.sourceBatchId} expiring in ${best.earliestExpiryDays} days. ` +
      `Transfer ${qty} units over ${best.distanceKm} km to cover ${toFac.name} until its next order arrives.`;
    proposals.push({
      id: `TRF-${String(n).padStart(3, '0')}`,
      medicineId: s.medicineId,
      medicineName: med.name,
      fromFacilityId: best.facilityId,
      fromFacilityName: best.facilityName,
      toFacilityId: s.facilityId,
      toFacilityName: toFac.name,
      qty,
      urgency: s.band,
      distanceKm: best.distanceKm,
      sourceBatchId: best.sourceBatchId,
      sourceExpiryDays: best.earliestExpiryDays,
      daysToStockout: s.days,
      status: 'PENDING',
      reason
    });
  }
  return proposals;
}
