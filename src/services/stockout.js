/**
 * @file stockout.js
 * Predictive Stockout Intelligence — pure functions over the inventory data.
 * days-to-stockout = current stock / average daily consumption (mean of the
 * 30-day history). Risk bands are documented in core.js.
 */
import { mean, daysToStockout, riskBand, addDays, SIM_DATE } from './core.js';
import { facilityById, medicineById } from '../data/index.js';

export function analyseStockouts(stock) {
  const rows = [];
  for (const s of stock) {
    const avgDaily = mean(s.history);
    const days = daysToStockout(s.stock, avgDaily);
    const band = riskBand(days);
    const med = medicineById(s.medicineId);
    const fac = facilityById(s.facilityId);
    if (!fac || !med) continue; // every stock row references a known facility + medicine
    const last7 = mean(s.history.slice(-7));
    const prev7 = mean(s.history.slice(-14, -7));
    const trendPct = prev7 > 0 ? ((last7 - prev7) / prev7) * 100 : 0;
    const stockoutDate = addDays(SIM_DATE, Math.floor(days));
    const explanation =
      `${fac.name} consumes ${avgDaily.toFixed(2)} units/day of ${med.name}. ` +
      `Current stock is ${s.stock} units, so it lasts ${days.toFixed(1)} days — ` +
      `stockout expected ${stockoutDate}. ` +
      (band === 'CRITICAL'
        ? `Only ${Math.floor(days)} days of cover remain; immediate action is required.`
        : band === 'HIGH'
          ? `Cover is under 10 days; a transfer or order must be placed now.`
          : band === 'MEDIUM'
            ? `Cover is under 20 days; plan replenishment within the week.`
            : `Cover is comfortable at more than 20 days.`);
    rows.push({
      facilityId: s.facilityId,
      medicineId: s.medicineId,
      facilityName: fac.name,
      facilityFullName: fac.fullName,
      medicineName: med.name,
      category: med.category,
      stock: s.stock,
      avgDaily,
      days,
      band,
      stockoutDate,
      trendPct,
      history: s.history,
      leadTimeDays: med.leadTimeDays,
      unitCost: med.unitCost,
      explanation
    });
  }
  // Most urgent first.
  rows.sort((a, b) => a.days - b.days);
  return rows;
}
