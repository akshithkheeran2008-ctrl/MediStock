/**
 * @file simulation.js
 * Deterministic what-if scenario simulation over simulated inventory.
 *
 * Every scenario runs on a deep clone. The original dataset (including the
 * frozen seeded baseline) is never mutated, which the tests prove by
 * deep-comparing the input before and after each scenario type.
 */
import { analyseAll } from './index.js';
import { cloneInventory, executeTransfers } from './transactions.js';

/**
 * @typedef {object} ScenarioOptions
 * @property {number} [demandChangePct] e.g. 25 = +25% demand, -20 = -20%
 * @property {number} [shipmentDelayDays] added to every lead time
 * @property {number} [expiryAdvanceDays] expiry wave: batches expire sooner
 * @property {string | null} [stockoutFacilityId] facility depleted to zero
 * @property {number} [emergencyProcurementUnits] units added to each predicted-stockout record
 * @property {number} [emergencyLeadTimeReductionDays] lead-time days removed
 * @property {boolean} [applyRedistribution] execute pending transfers in the clone
 */

/**
 * @param {number | undefined} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
function clamp(value, min, max) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.min(max, Math.max(min, value));
}

/**
 * Summarize an analysis snapshot for baseline-vs-simulated comparison.
 * @param {import('./types.js').AnalysisResult} analysis
 * @returns {{ critical: number, high: number, predictedStockouts: number, expiringBatches: number, wastageValue: number, transferRequirements: number, procurementRecommendations: number, procurementCost: number }}
 */
export function summarizeAnalysis(analysis) {
  return {
    critical: analysis.stockouts.filter((r) => r.band === 'CRITICAL').length,
    high: analysis.stockouts.filter((r) => r.band === 'HIGH').length,
    predictedStockouts: analysis.kpis.predictedStockouts,
    expiringBatches: analysis.kpis.expiringSoon,
    wastageValue: analysis.kpis.wastageValue,
    transferRequirements: analysis.proposals.filter((p) => p.status === 'PENDING').length,
    procurementRecommendations: analysis.kpis.procurementNeeded,
    procurementCost: analysis.kpis.totalProcurementCost
  };
}

/**
 * Add emergency units to each baseline predicted-stockout record in the clone.
 * @param {import('./types.js').StockRecord[]} simulatedStock
 * @param {import('./types.js').AnalysisResult} baselineAnalysis
 * @param {number} emergencyUnits
 * @param {string | null | undefined} stockoutFacilityId
 */
function applyEmergencyProcurement(
  simulatedStock,
  baselineAnalysis,
  emergencyUnits,
  stockoutFacilityId
) {
  const atRisk = new Set(
    baselineAnalysis.stockouts
      .filter((r) => r.band === 'CRITICAL' || r.band === 'HIGH')
      .map((r) => `${r.facilityId}|${r.medicineId}`)
  );
  for (const record of simulatedStock) {
    if (!atRisk.has(`${record.facilityId}|${record.medicineId}`)) continue;
    if (stockoutFacilityId && record.facilityId === stockoutFacilityId) continue;
    record.stock += emergencyUnits;
    record.batches.push({
      batchId: `EMERG-${record.facilityId}-${record.medicineId}`,
      qty: emergencyUnits,
      expiryDays: 180
    });
  }
}

/**
 * Apply the per-record scenario mutations to one cloned stock record.
 * @param {import('./types.js').StockRecord} record
 * @param {{ demandChangePct: number, demandFactor: number, expiryAdvanceDays: number, stockoutFacilityId: string | null | undefined }} scenario
 */
function applyRecordScenario(record, scenario) {
  const { demandChangePct, demandFactor, expiryAdvanceDays, stockoutFacilityId } = scenario;
  if (demandChangePct !== 0) {
    record.history = record.history.map((v) => Math.round(v * demandFactor * 10000) / 10000);
  }
  if (expiryAdvanceDays > 0) {
    for (const batch of record.batches) {
      batch.expiryDays = Math.max(0, batch.expiryDays - expiryAdvanceDays);
    }
  }
  if (stockoutFacilityId && record.facilityId === stockoutFacilityId) {
    record.stock = 0;
    for (const batch of record.batches) batch.qty = 0;
  }
}

/**
 * @param {ReturnType<typeof summarizeAnalysis>} baseline
 * @param {ReturnType<typeof summarizeAnalysis>} simulated
 * @returns {Record<string, number>}
 */
function summaryDelta(baseline, simulated) {
  /** @type {Record<string, number>} */
  const delta = {};
  for (const key of Object.keys(baseline)) {
    delta[key] =
      simulated[/** @type {keyof typeof simulated} */ (key)] -
      baseline[/** @type {keyof typeof baseline} */ (key)];
  }
  return delta;
}

/**
 * Run a deterministic scenario. Returns baseline and simulated summaries,
 * their deltas, the simulated inventory clone and both full analyses.
 * @param {import('./types.js').StockRecord[]} stock original inventory (never mutated)
 * @param {ScenarioOptions} [options]
 * @returns {{ baseline: ReturnType<typeof summarizeAnalysis>, simulated: ReturnType<typeof summarizeAnalysis>, delta: Record<string, number>, baselineAnalysis: import('./types.js').AnalysisResult, simulatedAnalysis: import('./types.js').AnalysisResult, simulatedStock: import('./types.js').StockRecord[], appliedTransfers: string[], failedTransfers: { id: string, code: string, error: string }[], leadTimeDeltaDays: number }}
 */
export function runScenario(stock, options = {}) {
  const demandChangePct = clamp(options.demandChangePct, -90, 500);
  const shipmentDelayDays = Math.trunc(clamp(options.shipmentDelayDays, 0, 60));
  const expiryAdvanceDays = Math.trunc(clamp(options.expiryAdvanceDays, 0, 365));
  const emergencyUnits = Math.trunc(clamp(options.emergencyProcurementUnits, 0, 100000));
  const leadReduction = Math.trunc(clamp(options.emergencyLeadTimeReductionDays, 0, 60));
  const leadTimeDeltaDays = shipmentDelayDays - leadReduction;

  const baselineAnalysis = analyseAll(stock);
  const simulatedStock = cloneInventory(Array.isArray(stock) ? stock : []);

  const demandFactor = 1 + demandChangePct / 100;
  for (const record of simulatedStock) {
    applyRecordScenario(record, {
      demandChangePct,
      demandFactor,
      expiryAdvanceDays,
      stockoutFacilityId: options.stockoutFacilityId
    });
  }

  if (emergencyUnits > 0) {
    applyEmergencyProcurement(
      simulatedStock,
      baselineAnalysis,
      emergencyUnits,
      options.stockoutFacilityId
    );
  }

  let finalStock = simulatedStock;
  /** @type {string[]} */
  let appliedTransfers = [];
  /** @type {{ id: string, code: string, error: string }[]} */
  let failedTransfers = [];
  if (options.applyRedistribution) {
    const intermediate = analyseAll(finalStock, { leadTimeDeltaDays });
    const executed = executeTransfers(
      finalStock,
      intermediate.proposals.filter((p) => p.status === 'PENDING')
    );
    finalStock = executed.stock;
    appliedTransfers = executed.applied;
    failedTransfers = executed.failed;
  }

  const simulatedAnalysis = analyseAll(finalStock, { leadTimeDeltaDays });
  const baseline = summarizeAnalysis(baselineAnalysis);
  const simulated = summarizeAnalysis(simulatedAnalysis);
  const delta = summaryDelta(baseline, simulated);

  return {
    baseline,
    simulated,
    delta,
    baselineAnalysis,
    simulatedAnalysis,
    simulatedStock: finalStock,
    appliedTransfers,
    failedTransfers,
    leadTimeDeltaDays
  };
}
