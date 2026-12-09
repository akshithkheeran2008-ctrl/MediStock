/// <reference types="vite/client" />
import { useEffect, useMemo, useRef, useState } from 'react';
import { FACILITIES, MEDICINES, STOCK } from '../data/inventory.js';
import { validateTransferDecision } from '../security/validators.js';
import { decideTransfer, fetchInventory, fetchTransfers, healthCheck } from '../services/api.js';
import { analyseAll } from '../services/index.js';
import { buildDecisions } from '../services/decisions.js';
import { pendingProposals } from '../services/redistribution.js';
import { executeTransfer, proposalSignature } from '../services/transactions.js';

// Build-time flag: when unset (default demo mode) no backend call is made.
const API_URL = import.meta.env.VITE_API_URL;

/**
 * Render-scoped values a transfer decision needs. Built fresh on every
 * render, exactly like the closures this replaces, so a decision always
 * sees the proposals/inventory of the render that created the handler.
 * @typedef {object} SupplyDecisionContext
 * @property {import('../services/types.js').ProposalRow[]} proposals
 * @property {import('../services/types.js').AnalysisResult} live
 * @property {import('../services/types.js').StockRecord[]} inventory
 * @property {string[]} executedIds
 * @property {(stock: import('../services/types.js').StockRecord[]) => void} setInventory
 * @property {(proposals: import('../services/types.js').ProposalRow[]) => void} setProposals
 * @property {(ids: string[]) => void} setExecutedIds
 * @property {{ current: number }} nextProposalNumber
 * @property {{ current: Set<string> }} pendingApiIds
 * @property {(status: string) => void} setBackendStatus
 * @property {(title: string, body: string, tone?: string) => void} addToast
 * @property {(actor: string, action: string, target: string, type?: string) => void} logAudit
 */

function useBackendStatus() {
  // 'demo' when VITE_API_URL is unset (default): no network, behaviour
  // identical to before. Otherwise checking/connected/auth-required/offline.
  const [backendStatus, setBackendStatus] = useState(API_URL ? 'checking' : 'demo');

  useEffect(() => {
    if (!API_URL) return;
    let cancelled = false;
    (async () => {
      if (!(await healthCheck())) {
        if (!cancelled) setBackendStatus('offline');
        return;
      }
      // Reads need a login token (none is collected in demo UI yet), so a
      // 401 here means reachable-but-unauthenticated, not offline. Backend
      // rows are not merged into local state; local engine stays the source
      // of truth for rendering until an authenticated sync exists.
      const reads = await Promise.allSettled([fetchInventory(), fetchTransfers()]);
      if (!cancelled) {
        setBackendStatus(
          reads.every((r) => r.status === 'fulfilled') ? 'connected' : 'auth-required'
        );
      }
    })().catch(() => {
      if (!cancelled) setBackendStatus('offline');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return { backendStatus, setBackendStatus };
}

/**
 * Merge recalculated pending proposals with retained decided proposals.
 * Proposals whose signature was already approved/denied are not re-offered.
 * @param {import('../services/types.js').ProposalRow[]} decided
 * @param {import('../services/types.js').ProposalRow[]} recalculated
 * @returns {import('../services/types.js').ProposalRow[]}
 * @param {{ current: number }} nextProposalNumber
 */
function mergeProposals(decided, recalculated, nextProposalNumber) {
  const decidedSignatures = new Set(decided.map(proposalSignature));
  const fresh = recalculated
    .filter((p) => !decidedSignatures.has(proposalSignature(p)))
    .map((p) => {
      const id = `TRF-${String(nextProposalNumber.current).padStart(3, '0')}`;
      nextProposalNumber.current += 1;
      return { ...p, id, status: /** @type {'PENDING'} */ ('PENDING') };
    });
  return [...decided, ...fresh];
}

/**
 * Proposals already decided (approved/denied), retained for audit
 * visibility while pending proposals are recalculated around them.
 * @param {import('../services/types.js').ProposalRow[]} proposals
 * @returns {import('../services/types.js').ProposalRow[]}
 */
function decidedProposals(proposals) {
  return proposals.filter((proposal) => proposal.status !== 'PENDING');
}

/**
 * Apply a validated decision to local state (the demo-mode path, and the
 * fallback / UI sync when a backend is configured).
 * @param {string} id
 * @param {SupplyDecisionContext} ctx
 * @param {'approve' | 'deny'} safeDecision
 * @param {import('../services/types.js').ProposalRow} proposal
 */
function applyDecision(ctx, id, safeDecision, proposal) {
  const { proposals, live, inventory, executedIds } = ctx;
  const { setInventory, setProposals, setExecutedIds, nextProposalNumber } = ctx;
  const { addToast, logAudit } = ctx;
  try {
    if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(10);
  } catch {
    /* vibration unavailable — the decision still goes through */
  }

  if (safeDecision === 'deny') {
    const denied = { ...proposal, status: /** @type {'DENIED'} */ ('DENIED') };
    const decided = [...decidedProposals(proposals), denied];
    setProposals(mergeProposals(decided, live.proposals, nextProposalNumber));
    logAudit(
      'Pharmacist (Authorised)',
      `Denied transfer ${id}: ${proposal.qty} units of ${proposal.medicineName} from ${proposal.fromFacilityName} to ${proposal.toFacilityName}`,
      `${proposal.medicineName} @ ${proposal.toFacilityName}`,
      'human'
    );
    addToast('Transfer denied', `${id} — no stock moved. Logged to audit trail.`, 'red');
    return;
  }

  const result = executeTransfer({ stock: inventory, proposal, executedIds });
  if (!result.ok || !result.proposal || !result.audit) {
    addToast('Transfer could not be executed', result.error ?? 'Validation failed.', 'red');
    return;
  }
  const decided = [...decidedProposals(proposals), result.proposal];
  const recalculated = analyseAll(result.stock);
  setInventory(result.stock);
  setExecutedIds(result.executedIds ?? executedIds);
  setProposals(mergeProposals(decided, recalculated.proposals, nextProposalNumber));
  logAudit(result.audit.actor, result.audit.action, result.audit.target, result.audit.type);
  addToast(
    'Transfer approved and executed',
    `${id} — ${proposal.qty} units moved. Intelligence recalculated.`,
    'green'
  );
}

/**
 * @param {SupplyDecisionContext} ctx
 * @param {string} id
 * @param {unknown} decision
 */
function decideProposalWithContext(ctx, id, decision) {
  const { proposals, pendingApiIds, setBackendStatus, addToast } = ctx;
  const validatedDecision = validateTransferDecision(decision);
  if (!validatedDecision.ok) return;
  const safeDecision = validatedDecision.value;
  const proposal = proposals.find((p) => p.id === id);
  if (!proposal) return;
  if (proposal.status !== 'PENDING' || pendingApiIds.current.has(id)) {
    addToast('Transfer already decided', `${id} is ${proposal.status}; duplicate blocked.`, 'red');
    return;
  }
  if (!API_URL) {
    applyDecision(ctx, id, safeDecision, proposal);
    return;
  }
  // Backend configured: try the API first, then apply locally either way
  // (success keeps UI in sync; failure is the graceful local fallback).
  pendingApiIds.current.add(id);
  decideTransfer(id, safeDecision)
    .catch(() => setBackendStatus('offline'))
    .finally(() => {
      pendingApiIds.current.delete(id);
      applyDecision(ctx, id, safeDecision, proposal);
    });
}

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
  const { backendStatus, setBackendStatus } = useBackendStatus();
  const nextProposalNumber = useRef(101);
  const pendingApiIds = useRef(/** @type {Set<string>} */ (new Set()));

  const live = useMemo(() => analyseAll(inventory), [inventory]);
  const decisions = useMemo(
    () =>
      buildDecisions({
        stockouts: live.stockouts,
        expiry: live.expiry,
        proposals: pendingProposals(proposals),
        procurement: live.procurement
      }),
    [live, proposals]
  );
  const kpis = useMemo(
    () => ({
      ...live.kpis,
      transfersProposed: pendingProposals(proposals).length
    }),
    [live, proposals]
  );

  /**
   * @param {string} id
   * @param {unknown} decision
   */
  const decideProposal = (id, decision) =>
    decideProposalWithContext(
      {
        proposals,
        live,
        inventory,
        executedIds,
        setInventory,
        setProposals,
        setExecutedIds,
        nextProposalNumber,
        pendingApiIds,
        setBackendStatus,
        addToast,
        logAudit
      },
      id,
      decision
    );

  return {
    ...live,
    decisions,
    kpis,
    proposals,
    inventory,
    executedIds,
    backendStatus,
    decideProposal,
    facilities: FACILITIES,
    medicines: MEDICINES
  };
}
