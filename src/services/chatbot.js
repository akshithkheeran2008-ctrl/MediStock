/**
 * MediStock Assistant — deterministic chatbot brain.
 *
 * Answers are computed from the live engine analysis (simulated data), never
 * hardcoded verdicts. No external AI service or API key is used, so the
 * chatbot works offline and every number can be traced to the engine.
 */

import { inr } from './core.js';

/**
 * @param {string} text
 * @returns {string}
 */
function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * @typedef {object} ChatData
 * @property {Array<any>} stockouts
 * @property {Array<any>} expiry
 * @property {Array<any>} proposals
 * @property {Array<any>} procurement
 * @property {any} kpis
 * @property {Array<any>} facilities
 * @property {Array<any>} medicines
 */

export const CHAT_SUGGESTIONS = [
  'What is critical today?',
  'Why TRF-004?',
  'Which medicines expire soon?',
  'Show pending transfers',
  'Procurement cost?',
  'Medicine X status'
];

/**
 * Explain one transfer proposal from its engine fields.
 * @param {any} p
 * @returns {string}
 */
function explainProposal(p) {
  const timing =
    p.feasibility === 'LATE'
      ? `LATE alternative: arrives ${Math.abs(p.arrivalMarginHours)} h after stockout.`
      : `FEASIBLE: arrives ${p.arrivalMarginHours} h before stockout.`;
  return `${p.id}: ${p.reason} ${timing} Reorder point ${p.reorderPoint} units (safety stock ${p.safetyStock}); status ${p.status}.`;
}

/**
 * @param {string} q normalized question
 * @param {ChatData} data
 * @returns {string | null}
 */
function transferAnswer(q, data) {
  const pending = data.proposals.filter((p) => p.status === 'PENDING');
  const idMatch = /\btrf (\d{1,4})\b/.exec(q);
  if (idMatch) {
    const id = `TRF-${String(Number(idMatch[1])).padStart(3, '0')}`;
    const proposal = data.proposals.find((p) => p.id === id);
    return proposal
      ? explainProposal(proposal)
      : `No proposal ${id} exists. ${pending.length} transfers are pending.`;
  }
  if (q.includes('transfer') || q.includes('redistribut')) {
    const top = pending
      .slice(0, 3)
      .map(
        (p) =>
          `${p.id}: ${p.qty} units of ${p.medicineName} from ${p.fromFacilityName} to ${p.toFacilityName}`
      );
    const late = pending.filter((p) => p.feasibility === 'LATE').length;
    return `${pending.length} transfers are pending approval (${pending.length - late} feasible, ${late} late). Examples: ${top.join('; ')}. Ask "Why TRF-004?" for reasoning; approve/deny on Smart Redistribution.`;
  }
  return null;
}

/**
 * @param {string} q
 * @param {ChatData} data
 * @returns {string | null}
 */
function medicineAnswer(q, data) {
  const medicine = [...data.medicines]
    .sort((a, b) => b.name.length - a.name.length)
    .find((m) => q.includes(normalize(m.name)) || q.includes(normalize(m.id)));
  if (!medicine || q.includes('expire')) return null;
  const rows = data.stockouts
    .filter((r) => r.medicineId === medicine.id)
    .sort((a, b) => a.days - b.days);
  if (rows.length === 0) return `${medicine.name} is not stocked anywhere (simulated).`;
  if (q.includes('forecast') || q.includes('predict')) {
    const r = rows[0];
    return `${medicine.name} forecast (Holt statistical model on simulated history): ${r.forecastDaily.toFixed(2)} units/day next 7 days at ${r.facilityName}, trend ${r.forecastTrendPerDay >= 0 ? '+' : ''}${r.forecastTrendPerDay.toFixed(3)}/day. Measured holdout MAE ${r.forecastHoldoutMae.toFixed(2)} vs naive-mean ${r.forecastNaiveMae.toFixed(2)}.`;
  }
  if (q.includes('why') || q.includes('critical')) {
    const worst = rows[0];
    return (
      `${medicine.name} is most at risk at ${worst.facilityName}: ${worst.stock} units at ${worst.avgDaily.toFixed(2)}/day = ${worst.days.toFixed(1)} days cover (${worst.band}), ` +
      `stockout ${worst.stockoutDate}. Lead time ${worst.leadTimeDays} days, safety stock ${worst.safetyStock} units, reorder point ${worst.reorderPoint} — ` +
      `current stock is ${worst.belowReorderPoint ? 'below' : 'above'} the reorder point, so ${worst.belowReorderPoint ? 'a transfer or order is needed now' : 'cover is adequate'}.`
    );
  }
  const lines = rows.map(
    (r) => `${r.facilityName}: ${r.stock} units, ${r.days.toFixed(1)} days cover (${r.band})`
  );
  return `${medicine.name} status — ${lines.join('; ')}.`;
}

/**
 * @param {string} q
 * @param {ChatData} data
 * @returns {string | null}
 */
function facilityAnswer(q, data) {
  const facility = data.facilities.find(
    (f) =>
      q.includes(normalize(f.name)) ||
      q.includes(`facility ${f.id.toLowerCase()}`) ||
      (f.shortName && q.includes(normalize(f.shortName)))
  );
  if (!facility || q.includes('critical') || q.includes('transfer')) return null;
  const pending = data.proposals.filter((p) => p.status === 'PENDING');
  const rows = data.stockouts.filter((r) => r.facilityId === facility.id);
  const critical = rows.filter((r) => r.band === 'CRITICAL');
  const worst = [...rows].sort((a, b) => a.days - b.days)[0];
  const incoming = pending.filter((p) => p.toFacilityId === facility.id).length;
  const outgoing = pending.filter((p) => p.fromFacilityId === facility.id).length;
  return `${facility.name}: ${rows.length} stock lines, ${critical.length} critical. Worst is ${worst ? `${worst.medicineName} at ${worst.days.toFixed(1)} days` : 'none'}. Pending transfers: ${incoming} incoming, ${outgoing} outgoing.`;
}

/** @param {Array<any>} stockouts @returns {string} */
function forecastSummary(stockouts) {
  const n = stockouts.length || 1;
  const mae = stockouts.reduce((a, r) => a + (r.forecastHoldoutMae || 0), 0) / n;
  const naive = stockouts.reduce((a, r) => a + (r.forecastNaiveMae || 0), 0) / n;
  return `Forecasting uses Holt linear-trend smoothing fit per stock line on simulated 30-day history (statistical model, not deep learning). Mean holdout MAE ${mae.toFixed(2)} vs naive-mean ${naive.toFixed(2)} across ${stockouts.length} lines. Ask e.g. "Medicine X forecast".`;
}

/**
 * @param {string} q
 * @param {ChatData} data
 * @returns {string | null}
 */
function criticalTopicAnswer(q, data) {
  if (!(q.includes('critical') || q.includes('stockout') || q.includes('shortage'))) return null;
  const { stockouts, kpis } = data;
  const lines = stockouts
    .filter((r) => r.band === 'CRITICAL')
    .sort((a, b) => a.days - b.days)
    .slice(0, 5)
    .map((r) => `${r.medicineName} at ${r.facilityName} (${r.days.toFixed(1)} days)`);
  return `There are ${kpis.criticalCount} critical stockouts and ${kpis.predictedStockouts} predicted. Most urgent: ${lines.join('; ')}.`;
}

/**
 * @param {string} q
 * @param {ChatData} data
 * @returns {string | null}
 */
function expiryTopicAnswer(q, data) {
  if (!(q.includes('expir') || q.includes('wastage') || q.includes('waste'))) return null;
  const { expiry, kpis } = data;
  const lines = [...expiry]
    .sort((a, b) => b.wastageValue - a.wastageValue)
    .slice(0, 3)
    .map((r) => `${r.medicineName} at ${r.facilityName} (${inr(r.wastageValue)} at risk)`);
  return `${kpis.expiringSoon} batches expire in 30 days (${inr(kpis.wastageValue)} wastage risk). Highest: ${lines.join('; ')}.`;
}

/**
 * @param {string} q
 * @param {ChatData} data
 * @returns {string | null}
 */
function procurementTopicAnswer(q, data) {
  if (!(q.includes('procure') || q.includes('order') || q.includes('cost') || q.includes('buy'))) {
    return null;
  }
  const { procurement, kpis } = data;
  const late = procurement.filter((r) => r.arrivesAfterStockout).length;
  return `${procurement.length} procurement recommendations total ${inr(kpis.totalProcurementCost)}; ${late} arrive after stockout, so transfers must cover those gaps. See Procurement Planning.`;
}

/**
 * @param {string} q
 * @param {ChatData} data
 * @returns {string | null}
 */
function forecastTopicAnswer(q, data) {
  if (!(q.includes('forecast') || q.includes('model'))) return null;
  return forecastSummary(data.stockouts);
}

/**
 * @param {string} q
 * @param {ChatData} data
 * @returns {string | null}
 */
function summaryTopicAnswer(q, data) {
  if (!(
    q.includes('summary') ||
    q.includes('status') ||
    q.includes('today') ||
    q.includes('overview')
  )) {
    return null;
  }
  const { proposals, kpis } = data;
  const pending = proposals.filter((p) => p.status === 'PENDING');
  return `Today (simulated): ${kpis.totalPairs} stock lines, ${kpis.criticalCount} critical, ${kpis.predictedStockouts} predicted, ${kpis.expiringSoon} expiring (${inr(kpis.wastageValue)} at risk), ${pending.length} pending transfers, procurement ${inr(kpis.totalProcurementCost)}.`;
}

/**
 * @param {string} q
 * @param {ChatData} data
 * @returns {string | null}
 */
function topicAnswer(q, data) {
  return (
    criticalTopicAnswer(q, data) ??
    expiryTopicAnswer(q, data) ??
    procurementTopicAnswer(q, data) ??
    forecastTopicAnswer(q, data) ??
    summaryTopicAnswer(q, data)
  );
}

/**
 * @param {string} question
 * @param {ChatData} data
 * @returns {string}
 */
export function answerQuestion(question, data) {
  const q = normalize(question);
  const pending = data.proposals.filter((p) => p.status === 'PENDING');
  if (!q || /^(hi|hello|hey|namaste)\b/.test(q)) {
    return `Hello! ${data.kpis.criticalCount} critical stockouts, ${pending.length} pending transfers, ${data.kpis.expiringSoon} batches expiring soon (simulated). Ask about stockouts, expiry, transfers, procurement, a medicine, or a facility.`;
  }
  if (q.includes('help') || q.includes('what can you')) {
    return 'Try: "What is critical today?", "Why TRF-004?", "Show pending transfers", "Procurement cost?"';
  }
  return (
    transferAnswer(q, data) ??
    medicineAnswer(q, data) ??
    facilityAnswer(q, data) ??
    topicAnswer(q, data) ??
    'No match. Try asking about critical stockouts, expiry, transfers, procurement, a medicine, or a facility.'
  );
}
