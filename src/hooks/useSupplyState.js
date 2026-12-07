import { useState } from 'react';
import { FACILITIES, MEDICINES } from '../data/inventory';

/**
 * Manages the medicine supply domain: the engine analysis plus the live
 * transfer-proposal decisions. Mirrors the domain-hook pattern of
 * useAlertsState — the hook receives the toast dispatcher and audit logger.
 * @param {any} analysis - The engine's analyseAll() output
 * @param {Function} addToast - Toast dispatcher
 * @param {Function} logAudit - Audit logger
 */
export function useSupplyState(analysis, addToast, logAudit) {
  const [proposals, setProposals] = useState(analysis.proposals);

  const decideProposal = (id, decision) => {
    // Only the two real decisions are accepted. Anything else (a typo, a
    // tampered call, an unexpected value) is ignored — it must never
    // silently become a denial or write an audit entry.
    if (decision !== 'approve' && decision !== 'deny') return;
    const proposal = proposals.find((p) => p.id === id);
    if (!proposal || proposal.status !== 'PENDING') return;
    // Haptic confirmation on phones (guarded — desktop browsers ignore it).
    try {
      if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(10);
    } catch {
      /* vibration unavailable — the decision still goes through */
    }
    const status = decision === 'approve' ? 'APPROVED' : 'DENIED';
    setProposals((prev) => prev.map((p) => (p.id === id ? { ...p, status } : p)));
    const action =
      decision === 'approve'
        ? `Approved transfer ${id}: ${proposal.qty} units of ${proposal.medicineName} from ${proposal.fromFacilityName} to ${proposal.toFacilityName}`
        : `Denied transfer ${id}: ${proposal.qty} units of ${proposal.medicineName} from ${proposal.fromFacilityName} to ${proposal.toFacilityName}`;
    logAudit(
      'Pharmacist (Authorised)',
      action,
      `${proposal.medicineName} @ ${proposal.toFacilityName}`,
      'human'
    );
    addToast(
      `Transfer ${status === 'APPROVED' ? 'approved' : 'denied'}`,
      `${id} — ${proposal.qty} units of ${proposal.medicineName}. The decision is written to the audit trail.`,
      status === 'APPROVED' ? 'green' : 'red'
    );
  };

  return {
    ...analysis,
    proposals,
    decideProposal,
    facilities: FACILITIES,
    medicines: MEDICINES
  };
}
