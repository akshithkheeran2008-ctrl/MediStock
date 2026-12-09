/**
 * Shared badge colour maps — one source of truth for risk/status/action
 * badges. These were duplicated verbatim across six page files; any colour
 * change now happens here, not in six places.
 */

/** Risk bands from src/services/core.js — CRITICAL ≤5d, HIGH ≤10d, MEDIUM ≤20d, LOW otherwise. */
/** @type {Record<import('../services/types.js').RiskBand, string>} */
export const RISK_STYLES = {
  CRITICAL: 'bg-rose-500/20 text-rose-300 ring-rose-400/40',
  HIGH: 'bg-orange-500/20 text-orange-300 ring-orange-400/40',
  MEDIUM: 'bg-amber-500/20 text-amber-300 ring-amber-400/40',
  LOW: 'bg-emerald-400/15 text-emerald-300 ring-emerald-400/30'
};

/** Transfer proposal decision states. */
/** @type {Record<import('../services/types.js').ProposalStatus, string>} */
export const STATUS_STYLES = {
  PENDING: 'bg-amber-500/20 text-amber-300 ring-amber-400/40',
  APPROVED: 'bg-emerald-400/15 text-emerald-300 ring-emerald-400/30',
  DENIED: 'bg-rose-500/20 text-rose-300 ring-rose-400/40'
};

/** Expiry recommended actions. */
/** @type {Record<import('../services/types.js').ExpiryAction, string>} */
export const ACTION_STYLES = {
  Redistribute: 'bg-cyan-400/15 text-cyan-300 ring-cyan-400/30',
  'Use first (FEFO)': 'bg-amber-500/20 text-amber-300 ring-amber-400/40',
  'No action': 'bg-emerald-400/15 text-emerald-300 ring-emerald-400/30'
};
