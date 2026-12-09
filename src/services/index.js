/**
 * @file index.js
 * MediStock engine — single entry point. Every number on every page comes
 * from here, computed from the simulated inventory data. Nothing is
 * hardcoded in the UI.
 */
import { STOCK } from '../data/index.js';
import { analyseStockouts } from './stockout.js';
import { analyseExpiry } from './expiry.js';
import { matchRedistribution } from './redistribution.js';
import { planProcurement } from './procurement.js';
import { buildDecisions } from './decisions.js';
import { buildInitialLog } from './audit.js';
import { validateStock } from './core.js';

/**
 * Run the complete deterministic analysis. Invalid records are reported in
 * `validationIssues`; defensive service functions skip or clamp unsafe values
 * instead of letting NaN/Infinity poison the whole snapshot.
 * @param {import('./types.js').StockRecord[]} [stock]
 * @param {{ leadTimeDeltaDays?: number }} [options] scenario-only lead-time shift
 * @returns {import('./types.js').AnalysisResult}
 */
export function analyseAll(stock = STOCK, options = {}) {
  const leadTimeDeltaDays =
    typeof options.leadTimeDeltaDays === 'number' && Number.isFinite(options.leadTimeDeltaDays)
      ? Math.trunc(options.leadTimeDeltaDays)
      : 0;
  const safeStock = Array.isArray(stock) ? stock : [];
  const validationIssues = validateStock(stock);
  const stockouts = analyseStockouts(safeStock);
  const expiry = analyseExpiry(safeStock, stockouts);
  const proposals = matchRedistribution(safeStock, stockouts, leadTimeDeltaDays);
  const procurement = planProcurement(safeStock, stockouts, leadTimeDeltaDays);
  const decisions = buildDecisions({ stockouts, expiry, proposals, procurement });
  const auditLog = buildInitialLog({ stockouts, proposals, procurement });

  const criticalCount = stockouts.filter((r) => r.band === 'CRITICAL').length;
  const predictedStockouts = stockouts.filter(
    (r) => r.band === 'CRITICAL' || r.band === 'HIGH'
  ).length;
  const expiringSoon = expiry.length;
  const wastageValue = Math.round(expiry.reduce((sum, e) => sum + e.wastageValue, 0));
  const totalProcurementCost = procurement.reduce((sum, p) => sum + p.totalCost, 0);

  return {
    stockouts,
    expiry,
    proposals,
    procurement,
    decisions,
    auditLog,
    validationIssues,
    kpis: {
      predictedStockouts,
      criticalCount,
      expiringSoon,
      wastageValue,
      transfersProposed: proposals.length,
      procurementNeeded: procurement.length,
      totalProcurementCost,
      totalPairs: stockouts.length
    }
  };
}

export { STOCK } from '../data/index.js';
export { sha256 } from '../utils/crypto.js';
export { verifyChain, appendEntry } from './audit.js';
export {
  SIM_DATE,
  SIM_DATE_LABEL,
  riskBand,
  formatDate,
  addDays,
  inr,
  travelTimeLabel
} from './core.js';
export { compareFacilities, compareMedicine, transferImpact } from './compare.js';
export { projectedImpact } from './impact.js';
export { validateStock } from './core.js';
export {
  cloneInventory,
  executeTransfer,
  executeTransfers,
  proposalSignature,
  validateTransfer
} from './transactions.js';
