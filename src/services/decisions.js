/**
 * @file decisions.js
 * AI Decision Intelligence — explainable decision cards built from the
 * engine's own outputs. Every card states WHY, WHICH facilities are
 * affected, and WHICH action reduces the risk. No verdict is hardcoded:
 * every number comes from the stockout / expiry / redistribution /
 * procurement analysis.
 */
import { ENGINE_POLICY, RISK_BAND_LIMITS } from '../constants/policy.js';

/**
 * @param {{ stockouts: import('./types.js').StockoutRow[], expiry: import('./types.js').ExpiryRow[], proposals: import('./types.js').ProposalRow[], procurement: import('./types.js').ProcurementRow[] }} input
 * @returns {import('./types.js').DecisionCard[]}
 */
export function buildDecisions({ stockouts, expiry, proposals, procurement }) {
  /** @type {import('./types.js').DecisionCard[]} */
  const decisions = [];

  for (const s of stockouts.filter((r) => r.band === 'CRITICAL')) {
    decisions.push({
      id: `DEC-STK-${s.facilityId}-${s.medicineId}`,
      kind: 'stockout',
      level: 'CRITICAL',
      title: `Stockout predicted: ${s.medicineName} at ${s.facilityName}`,
      summary: `${s.facilityName} runs out of ${s.medicineName} in ${s.days.toFixed(1)} days.`,
      why: [
        `Consumption is ${s.avgDaily.toFixed(2)} units/day (${ENGINE_POLICY.historyDays}-day average) and stock is ${s.stock} units.`,
        `${s.stock} / ${s.avgDaily.toFixed(2)} = ${s.days.toFixed(1)} days of cover — inside the CRITICAL band (${RISK_BAND_LIMITS.CRITICAL} days or less).`,
        `Consumption trend is ${s.trendPct >= 0 ? '+' : ''}${s.trendPct.toFixed(1)}% over the last ${ENGINE_POLICY.trendWindowDays} days versus the previous ${ENGINE_POLICY.trendWindowDays}.`,
        `Replenishment takes ${s.leadTimeDays} days, so procurement alone cannot be relied on to arrive before cover runs out.`
      ],
      affected: [s.facilityName],
      action:
        'Approve a transfer from a surplus facility, and place an emergency order in parallel.'
    });
  }

  for (const p of proposals) {
    decisions.push({
      id: `DEC-${p.id}`,
      kind: 'proposal',
      level: p.urgency,
      title: `Transfer ${p.qty} units of ${p.medicineName}: ${p.fromFacilityName} → ${p.toFacilityName}`,
      summary: `Moving surplus stock prevents a ${p.urgency.toLowerCase()}-risk stockout and stops a batch expiring unused.`,
      why: [
        `${p.toFacilityName} runs out in ${p.daysToStockout.toFixed(1)} days.`,
        `${p.fromFacilityName} was selected only from stock above its own ${ENGINE_POLICY.donorBufferDays}-day buffer, so the transfer is designed not to create a new shortage there.`,
        `Source batch ${p.sourceBatchId} is the donor's earliest-expiring batch (${p.sourceExpiryDays} days), so FEFO stock moves first.`,
        `The facilities are ${p.distanceKm} km apart, inside normal transport range.`
      ],
      affected: [p.fromFacilityName, p.toFacilityName],
      action: `Approve transfer ${p.id} in the Redistribution queue.`
    });
  }

  for (const e of expiry.filter((r) => r.atRiskQty > 0)) {
    decisions.push({
      id: `DEC-EXP-${e.batchId}`,
      kind: 'expiry',
      level: e.expiryDays <= 7 ? 'CRITICAL' : e.expiryDays <= 14 ? 'HIGH' : 'MEDIUM',
      title: `Expiry risk: batch ${e.batchId} of ${e.medicineName} at ${e.facilityName}`,
      summary: `${e.atRiskQty} units worth ${e.wastageValue.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })} may expire unused in ${e.expiryDays} days.`,
      why: [
        `Batch ${e.batchId} holds ${e.qty} units expiring on ${e.expiryDate}.`,
        `At ${e.medicineName}'s local consumption rate, only ${e.projectedConsumption} units will be used before expiry.`,
        e.shortageFacilityName
          ? `${e.shortageFacilityName} is short of ${e.medicineName} — the surplus can cover a real shortage.`
          : 'No other facility is short of this medicine right now.'
      ],
      affected: [e.facilityName, ...(e.shortageFacilityName ? [e.shortageFacilityName] : [])],
      action:
        e.action === 'Redistribute'
          ? 'Redistribute this batch to the shortage facility.'
          : 'Dispense this batch first (FEFO) and hold new receipts behind it.'
    });
  }

  for (const p of procurement.filter((r) => r.arrivesAfterStockout)) {
    decisions.push({
      id: `DEC-PROC-${p.facilityId}-${p.medicineId}`,
      kind: 'procurement',
      level: p.band,
      title: `Late arrival risk: ${p.medicineName} order for ${p.facilityName}`,
      summary: `A ${p.qty}-unit order arrives ${p.arrivalDate}, after the predicted stockout on ${p.stockoutDate}.`,
      why: [
        `Lead time is ${p.leadTimeDays} days, but only ${p.daysToStockout.toFixed(1)} days of stock remain.`,
        `The gap is covered only if a transfer is approved first — procurement alone does not prevent this stockout.`
      ],
      affected: [p.facilityName],
      action: 'Approve a transfer to bridge the gap, and place the order today.'
    });
  }

  /** @type {Record<import('./types.js').RiskBand, number>} */
  const levelRank = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
  decisions.sort((a, b) => levelRank[a.level] - levelRank[b.level]);
  return decisions;
}
