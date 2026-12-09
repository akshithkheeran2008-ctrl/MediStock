/**
 * @file stockout.js
 * Predictive Stockout Intelligence — pure functions over the inventory data.
 * days-to-stockout = current stock / average daily consumption (mean of the
 * 30-day history). Risk bands are documented in core.js.
 */
import {
  mean,
  stdDev,
  safetyStockUnits,
  daysToStockout,
  riskBand,
  addDays,
  SIM_DATE,
  RISK_BANDS
} from './core.js';
import { ENGINE_POLICY } from '../constants/policy.js';
import { forecastDemand } from './forecast.js';
import { facilityById, medicineById } from '../data/index.js';

/**
 * @param {import('./types.js').StockRecord[]} stock
 * @returns {import('./types.js').StockoutRow[]}
 */
export function analyseStockouts(stock) {
  /** @type {import('./types.js').StockoutRow[]} */
  const rows = [];
  for (const s of Array.isArray(stock) ? stock : []) {
    const history = Array.isArray(s.history) ? s.history : [];
    const avgDaily = mean(history);
    const days = daysToStockout(s.stock, avgDaily);
    const band = riskBand(days);
    const med = medicineById(s.medicineId);
    const fac = facilityById(s.facilityId);
    if (!fac || !med) continue; // every stock row references a known facility + medicine
    const trendWindow = ENGINE_POLICY.trendWindowDays;
    const last7 = mean(history.slice(-trendWindow));
    const prev7 = mean(history.slice(-trendWindow * 2, -trendWindow));
    const trendPct = prev7 > 0 ? ((last7 - prev7) / prev7) * 100 : 0;
    const stockoutDate = addDays(SIM_DATE, Math.floor(days));
    const demandStdDev = stdDev(history);
    const safetyStock = safetyStockUnits(history, med.leadTimeDays);
    const reorderPoint = Math.ceil(avgDaily * med.leadTimeDays + safetyStock);
    const fc = forecastDemand(history);
    const explanation =
      `${fac.name} consumes ${avgDaily.toFixed(2)} units/day of ${med.name}. ` +
      `Current stock is ${s.stock} units, so it lasts ${days.toFixed(1)} days — ` +
      `stockout expected ${stockoutDate}. ` +
      (band === 'CRITICAL'
        ? `Only ${Math.floor(days)} days of cover remain; act immediately.`
        : band === 'HIGH'
          ? `Cover is under ${RISK_BANDS.HIGH} days; transfer or order now.`
          : band === 'MEDIUM'
            ? `Cover is under ${RISK_BANDS.MEDIUM} days; plan replenishment within the week.`
            : `Cover is comfortable at more than ${RISK_BANDS.MEDIUM} days.`) +
      ` Holt forecast ${fc.forecastDaily.toFixed(2)}/day (holdout MAE ${fc.holdoutMae.toFixed(2)} vs naive ${fc.naiveMae.toFixed(2)}).`;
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
      history,
      leadTimeDays: med.leadTimeDays,
      demandStdDev,
      safetyStock,
      reorderPoint,
      belowReorderPoint: s.stock <= reorderPoint,
      forecastDaily: fc.forecastDaily,
      forecastTrendPerDay: fc.trendPerDay,
      forecastHoldoutMae: fc.holdoutMae,
      forecastNaiveMae: fc.naiveMae,
      unitCost: med.unitCost,
      explanation
    });
  }
  // Most urgent first.
  rows.sort((a, b) => a.days - b.days);
  return rows;
}
