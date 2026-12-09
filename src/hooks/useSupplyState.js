import { useMemo, useRef, useState } from 'react';
import { FACILITIES, MEDICINES, STOCK } from '../data/inventory';
import { validateTransferDecision } from '../security/validators.js';
import { analyseAll } from '../services/index.js';
import { buildDecisions } from '../services/decisions.js';
import { executeTransfer, proposalSignature } from '../services/transactions.js';

/**
 * Manages the medicine supply domain: live inventory, recalculated engine
 * intelligence, and transfer-proposal decisions.
 *
 * Approving a proposal executes it through the atomic transaction engine:
 * donor/receiver stock and batches actually move, then stockout, expiry,
 * redistribution, procurement, decision and KPI intelligence recalculates
 * from the updated inventory. Decided proposals are retained for audit
 * visibility; recalculated pending proposals receive fresh ids so they can
 * never collide with a decided proposal's id. Denying changes no stock.
 * The frozen seeded baseline (STOCK) is never mutated.
 * @param {import('../services/types.js').AnalysisResult} analysis initial analysis
 * @param {(title: string, body: string, tone?: string) => void} addToast
 * @param {(actor: string, action: string, target: string, type?: string) => void} logAudit
 */
export function useSupplyState(analysis, addToast, logAudit) {
  const [inventory, setInventory] = useState(STOCK);
  const [proposals, setProposals] = useState(analysis.proposals);
  const [executedIds, setExecutedIds] = useState(/** @type {string[]} */ ([]));
  const nextProposalNumber = useRef(101);

  const live = useMemo(() => analyseAll(inventory), [inventory]);
  const decisions = useMemo(
    () =>
      buildDecisions({
        stockouts: live.stockouts,
        expiry: live.expiry,
        proposals: proposals.filter((p) => p.status === 'PENDING'),
        procurement: live.procurement
      }),
    [live, proposals]
  );
  const kpis = useMemo(
    () => ({
      ...live.kpis,
      transfersProposed: proposals.filter((p) => p.status === 'PENDING').length
    }),
    [live, proposals]
  );

  /**
   * Merge recalculated pending proposals with retained decided proposals.
   * Proposals whose signature was already approved/denied are not re-offered.
   * @param {import('../services/types.js').ProposalRow[]} decided
   * @param {import('../services/types.js').ProposalRow[]} recalculated
   * @returns {import('../services/types.js').ProposalRow[]}
   */
  const mergeProposals = (decided, recalculated) => {
    const decidedSignatures = new Set(decided.map(proposalSignature));
    const fresh = recalculated
      .filter((p) => !decidedSignatures.has(proposalSignature(p)))
      .map((p) => {
        const id = `TRF-${String(nextProposalNumber.current).padStart(3, '0')}`;
        nextProposalNumber.current += 1;
        return { ...p, id, status: /** @type {'PENDING'} */ ('PENDING') };
      });
    return [...decided, ...fresh];
  };

  /**
   * @param {string} id
   * @param {unknown} decision
   */
  const decideProposal = (id, decision) => {
    const validatedDecision = validateTransferDecision(decision);
    if (!validatedDecision.ok) return;
    const safeDecision = validatedDecision.value;
    const proposal = proposals.find((p) => p.id === id);
    if (!proposal) return;
    if (proposal.status !== 'PENDING') {
      addToast(
        'Transfer already decided',
        `${id} is ${proposal.status}; duplicate blocked.`,
        'red'
      );
      return;
    }
    try {
      if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(10);
    } catch {
      /* vibration unavailable — the decision still goes through */
    }

    if (safeDecision === 'deny') {
      const denied = { ...proposal, status: /** @type {'DENIED'} */ ('DENIED') };
      const decided = [...proposals.filter((p) => p.status !== 'PENDING'), denied];
      setProposals(mergeProposals(decided, live.proposals));
      logAudit(
        'Pharmacist (Authorised)',
        `Denied transfer ${id}: ${proposal.qty} units of ${proposal.medicineName} from ${proposal.fromFacilityName} to ${proposal.toFacilityName}`,
        `${proposal.medicineName} @ ${proposal.toFacilityName}`,
        'human'
      );
      addToast(
        'Transfer denied',
        `${id} — no stock moved. Logged to audit trail.`,
        'red'
      );
      return;
    }

    const result = executeTransfer({ stock: inventory, proposal, executedIds });
    if (!result.ok || !result.proposal || !result.audit) {
      addToast('Transfer could not be executed', result.error ?? 'Validation failed.', 'red');
      return;
    }
    const decided = [...proposals.filter((p) => p.status !== 'PENDING'), result.proposal];
    const recalculated = analyseAll(result.stock);
    setInventory(result.stock);
    setExecutedIds(result.executedIds ?? executedIds);
    setProposals(mergeProposals(decided, recalculated.proposals));
    logAudit(result.audit.actor, result.audit.action, result.audit.target, result.audit.type);
    addToast(
      'Transfer approved and executed',
      `${id} — ${proposal.qty} units moved. Intelligence recalculated.`,
      'green'
    );
  };

  return {
    ...live,
    decisions,
    kpis,
    proposals,
    inventory,
    executedIds,
    decideProposal,
    facilities: FACILITIES,
    medicines: MEDICINES
  };
}
