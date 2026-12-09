/**
 * @file impact.js
 * Projected impact — what changes if every pending transfer proposal is
 * approved. Every figure is computed from the engine's own rows (stockouts,
 * expiry, proposals); nothing is estimated from outside the data, and
 * nothing here claims a real-world outcome. The dashboard labels these
 * numbers "projected" and "simulated" for exactly that reason.
 */
import { transferImpact } from './compare.js';
import { pendingProposals } from './redistribution.js';

/**
 * Project the effect of approving all PENDING transfer proposals.
 * @param {{ stockouts: import('./types.js').StockoutRow[], expiry: import('./types.js').ExpiryRow[], proposals: import('./types.js').ProposalRow[] }} data
 * @returns {{ transfers: number, daysCoverGained: number, criticalResolved: number, wastageAvoidedValue: number, wastageAvoidedUnits: number, arrivingBeforeStockout: number, feasibleTransfers: number, lateTransfers: number, totalTransportHours: number }}
 */
export function projectedImpact(data) {
  const { stockouts, expiry, proposals } = data;
  const pending = pendingProposals(proposals);
  const expiryByBatch = new Map(expiry.map((row) => [row.batchId, row]));
  const stockoutByPair = new Map(
    stockouts.map((row) => [`${row.facilityId}|${row.medicineId}`, row])
  );
  let daysCoverGained = 0;
  let criticalResolved = 0;
  let wastageAvoidedValue = 0;
  let wastageAvoidedUnits = 0;
  let arrivingBeforeStockout = 0;
  let feasibleTransfers = 0;
  let lateTransfers = 0;
  let totalTransportHours = 0;

  for (const proposal of pending) {
    if (proposal.arrivesBeforeStockout) arrivingBeforeStockout += 1;
    if (proposal.feasibility === 'LATE') lateTransfers += 1;
    else feasibleTransfers += 1;
    totalTransportHours += proposal.transportHours ?? 0;
    const impact = transferImpact(data, proposal);
    if (impact.destination) {
      daysCoverGained += impact.destination.daysAfter - impact.destination.daysBefore;
      if (
        impact.destination.bandBefore === 'CRITICAL' &&
        impact.destination.bandAfter !== 'CRITICAL'
      ) {
        criticalResolved += 1;
      }
    }
    // Wastage avoided: the transferred units come from the source's
    // earliest-expiring surplus batch. Only the units that would otherwise
    // have expired before use count as avoided wastage.
    const batch = expiryByBatch.get(proposal.sourceBatchId);
    const sourceRow = stockoutByPair.get(`${proposal.fromFacilityId}|${proposal.medicineId}`);
    if (batch && sourceRow && batch.atRiskQty > 0) {
      const avoidedUnits = Math.min(proposal.qty, batch.atRiskQty);
      wastageAvoidedUnits += avoidedUnits;
      wastageAvoidedValue += avoidedUnits * sourceRow.unitCost;
    }
  }

  return {
    transfers: pending.length,
    daysCoverGained: Math.round(daysCoverGained * 10) / 10,
    criticalResolved,
    wastageAvoidedValue: Math.round(wastageAvoidedValue),
    wastageAvoidedUnits: Math.round(wastageAvoidedUnits * 100) / 100,
    arrivingBeforeStockout,
    feasibleTransfers,
    lateTransfers,
    totalTransportHours: Math.round(totalTransportHours * 10) / 10
  };
}
