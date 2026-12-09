/**
 * MediStock Assistant — deterministic chatbot brain.
 *
 * Answers are computed from the live engine analysis (simulated data), never
 * hardcoded verdicts. No external AI service or API key is used, so the
 * chatbot works offline and every number can be traced to the engine.
 */

/**
 * @param {number} value
 * @returns {string}
 */
function inr(value) {
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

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
  'Which medicines expire soon?',
  'Show pending transfers',
  'Procurement cost?',
  'Medicine X status',
  'Facility A status'
];

/**
 * @param {string} question
 * @param {ChatData} data
 * @returns {string}
 */
export function answerQuestion(question, data) {
  const q = normalize(question);
  const { stockouts, expiry, proposals, procurement, kpis, facilities, medicines } = data;
  const pending = proposals.filter((p) => p.status === 'PENDING');

  if (!q || /^(hi|hello|hey|namaste)\b/.test(q)) {
    return `Hello! I am the MediStock Assistant. Right now there are ${kpis.criticalCount} critical stockouts, ${pending.length} pending transfers and ${kpis.expiringSoon} batches expiring soon (simulated data). Ask me about critical medicines, expiry, transfers, procurement, a medicine, or a facility.`;
  }

  if (q.includes('help') || q.includes('what can you')) {
    return 'You can ask: "What is critical today?", "Which medicines expire soon?", "Show pending transfers", "Procurement cost?", "Medicine X status", or "Facility A status". I answer from the live MediStock engine data.';
  }

  // Medicine lookup (longest name match wins)
  const medicine = [...medicines]
    .sort((a, b) => b.name.length - a.name.length)
    .find((m) => q.includes(normalize(m.name)) || q.includes(normalize(m.id)));
  if (medicine && !q.includes('critical') && !q.includes('expire')) {
    const rows = stockouts
      .filter((r) => r.medicineId === medicine.id)
      .sort((a, b) => a.days - b.days);
    if (rows.length === 0) return `${medicine.name} is not stocked at any facility in the simulated data.`;
    const lines = rows.map(
      (r) => `${r.facilityName}: ${r.stock} units, ${r.days.toFixed(1)} days cover (${r.band})`
    );
    return `${medicine.name} status — ${lines.join('; ')}.`;
  }

  // Facility lookup
  const facility = facilities.find(
    (f) =>
      q.includes(normalize(f.name)) ||
      q.includes(`facility ${f.id.toLowerCase()}`) ||
      (f.shortName && q.includes(normalize(f.shortName)))
  );
  if (facility && !q.includes('critical') && !q.includes('transfer')) {
    const rows = stockouts.filter((r) => r.facilityId === facility.id);
    const critical = rows.filter((r) => r.band === 'CRITICAL');
    const worst = [...rows].sort((a, b) => a.days - b.days)[0];
    const incoming = pending.filter((p) => p.toFacilityId === facility.id).length;
    const outgoing = pending.filter((p) => p.fromFacilityId === facility.id).length;
    return `${facility.name}: ${rows.length} stock lines, ${critical.length} critical. Worst is ${worst ? `${worst.medicineName} at ${worst.days.toFixed(1)} days` : 'none'}. Pending transfers: ${incoming} incoming, ${outgoing} outgoing.`;
  }

  if (q.includes('critical') || q.includes('stockout') || q.includes('shortage')) {
    const critical = stockouts
      .filter((r) => r.band === 'CRITICAL')
      .sort((a, b) => a.days - b.days)
      .slice(0, 5);
    const lines = critical.map(
      (r) => `${r.medicineName} at ${r.facilityName} (${r.days.toFixed(1)} days)`
    );
    return `There are ${kpis.criticalCount} critical stockouts and ${kpis.predictedStockouts} predicted stockouts. Most urgent: ${lines.join('; ')}. Open Predictive Stockouts for the full list.`;
  }

  if (q.includes('expir') || q.includes('wastage') || q.includes('waste')) {
    const top = [...expiry].sort((a, b) => b.wastageValue - a.wastageValue).slice(0, 3);
    const lines = top.map(
      (r) => `${r.medicineName} at ${r.facilityName} (${inr(r.wastageValue)} at risk)`
    );
    return `${kpis.expiringSoon} batches expire within 30 days, with ${inr(kpis.wastageValue)} total wastage risk. Highest: ${lines.join('; ')}.`;
  }

  if (q.includes('transfer') || q.includes('redistribut')) {
    const top = pending.slice(0, 3).map(
      (p) =>
        `${p.id}: ${p.quantity} units of ${p.medicineName} from ${p.fromFacilityName} to ${p.toFacilityName}`
    );
    return `${pending.length} transfers are pending approval. Examples: ${top.join('; ')}. Approve or deny them on the Smart Redistribution page — approval executes the stock move.`;
  }

  if (q.includes('procure') || q.includes('order') || q.includes('cost') || q.includes('buy')) {
    return `${procurement.length} procurement recommendations total ${inr(kpis.totalProcurementCost)}. Open Procurement Planning to see quantities, lead times and arrival dates.`;
  }

  if (q.includes('simulation') || q.includes('scenario') || q.includes('what if')) {
    return 'Open Scenario Simulation to test demand surges, shipment delays, expiry waves and emergency procurement against the baseline. Simulations never change the original data.';
  }

  if (q.includes('network') || q.includes('map') || q.includes('route')) {
    return `Open Supply Network to see all ${facilities.length} facilities and ${pending.length} pending transfer routes with risk status per facility.`;
  }

  if (q.includes('summary') || q.includes('status') || q.includes('today') || q.includes('overview')) {
    return `Today (simulated): ${kpis.totalPairs} stock lines, ${kpis.criticalCount} critical, ${kpis.predictedStockouts} predicted stockouts, ${kpis.expiringSoon} expiring batches (${inr(kpis.wastageValue)} wastage risk), ${pending.length} pending transfers, procurement ${inr(kpis.totalProcurementCost)}.`;
  }

  return 'I could not match that to MediStock data. Try asking about critical stockouts, expiry, pending transfers, procurement cost, a medicine name, or a facility name.';
}
