/**
 * @file procurement.js
 * Intelligent Procurement Planning — pure functions over the inventory data.
 *   reorder qty = (lead time + 14 days buffer) x avg daily consumption - current stock
 * Only positive quantities become recommendations. Arrival date = today +
 * lead time; if it falls after the predicted stockout date, the order is
 * flagged as arriving late.
 */
import { addDays, SIM_DATE } from './core.js';
import { ENGINE_POLICY } from '../constants/policy.js';
import { facilityById, medicineById } from '../data/index.js';

/**
 * @param {import('./types.js').StockRecord[]} stock - retained for API symmetry; planning uses stockout rows
 * @param {import('./types.js').StockoutRow[]} stockouts
 * @param {number} [leadTimeDeltaDays] scenario-only shipment delay / emergency lead-time change
 * @returns {import('./types.js').ProcurementRow[]}
 */
export function planProcurement(stock, stockouts, leadTimeDeltaDays = 0) {
  const leadDelta = Number.isFinite(leadTimeDeltaDays) ? Math.trunc(leadTimeDeltaDays) : 0;
  void stock;
  /** @type {import('./types.js').ProcurementRow[]} */
  const rows = [];
  for (const s of Array.isArray(stockouts) ? stockouts : []) {
    const med = medicineById(s.medicineId);
    const fac = facilityById(s.facilityId);
    if (!fac || !med) continue; // every stockout references a known facility + medicine
    const qty = Math.ceil(
      (Math.max(0, med.leadTimeDays + leadDelta) + ENGINE_POLICY.procurementBufferDays) *
        s.avgDaily -
        s.stock
    );
    if (qty <= 0) continue;
    const effectiveLeadTime = Math.max(0, med.leadTimeDays + leadDelta);
    const arrivalDate = addDays(SIM_DATE, effectiveLeadTime);
    const arrivesAfterStockout = arrivalDate > s.stockoutDate;
    const reason = arrivesAfterStockout
      ? `Order now — even with a ${effectiveLeadTime}-day lead time it arrives ${arrivalDate}, after the predicted stockout on ${s.stockoutDate}. A transfer should cover the gap.`
      : `Order ${qty} units to cover ${effectiveLeadTime} days of lead time plus a ${ENGINE_POLICY.procurementBufferDays}-day buffer; arrival ${arrivalDate} is before the predicted stockout on ${s.stockoutDate}.`;
    rows.push({
      facilityId: s.facilityId,
      medicineId: s.medicineId,
      facilityName: fac.name,
      medicineName: med.name,
      qty,
      unitCost: med.unitCost,
      totalCost: qty * med.unitCost,
      leadTimeDays: effectiveLeadTime,
      stockoutDate: s.stockoutDate,
      arrivalDate,
      arrivesAfterStockout,
      safetyStock: s.safetyStock ?? 0,
      reorderPoint: s.reorderPoint ?? 0,
      belowReorderPoint: s.belowReorderPoint ?? false,
      forecastDaily: s.forecastDaily,
      forecastTrendPerDay: s.forecastTrendPerDay,
      forecastHoldoutMae: s.forecastHoldoutMae,
      forecastNaiveMae: s.forecastNaiveMae,
      stockoutGapDays: Math.max(0, Math.round((effectiveLeadTime - s.days) * 10) / 10),
      daysToStockout: s.days,
      band: s.band,
      reason
    });
  }
  // Most urgent stockout first.
  rows.sort((a, b) => a.daysToStockout - b.daysToStockout);
  return rows;
}
