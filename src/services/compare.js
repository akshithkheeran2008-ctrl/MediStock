/**
 * @file compare.js
 * Compare — GitHub-style comparison for supply data. Pure functions over the
 * engine output (analyseAll). Nothing here changes the engine or any number;
 * every value is recomputed from the same stockout, expiry and proposal rows
 * the other pages show.
 */
import { riskBand, daysToStockout } from './core.js';
import { ENGINE_POLICY } from '../constants/policy.js';
import { medicineById } from '../data/index.js';

/**
 * @typedef {object} CompareData
 * @property {import('./types.js').StockoutRow[]} stockouts
 * @property {import('./types.js').ExpiryRow[]} expiry
 * @property {import('./types.js').ProposalRow[]} proposals
 */

/**
 * Summarise one facility for a side-by-side comparison.
 * @param {CompareData} data
 * @param {string} facilityId
 */
export function facilitySummary(data, facilityId) {
  const { stockouts, expiry, proposals } = data;
  let critical = 0;
  let high = 0;
  for (const r of stockouts) {
    if (r.facilityId !== facilityId) continue;
    if (r.band === 'CRITICAL') critical += 1;
    else if (r.band === 'HIGH') high += 1;
  }
  const exp = expiry.filter((e) => e.facilityId === facilityId);
  let transfersOut = 0;
  let transfersIn = 0;
  for (const p of proposals) {
    if (p.status !== 'PENDING') continue;
    if (p.fromFacilityId === facilityId) transfersOut += 1;
    if (p.toFacilityId === facilityId) transfersIn += 1;
  }
  return {
    facilityId,
    critical,
    high,
    predicted: critical + high,
    expiringBatches: exp.length,
    wastageValue: Math.round(exp.reduce((sum, e) => sum + e.wastageValue, 0)),
    transfersOut,
    transfersIn
  };
}

/**
 * Which side is worse off for one medicine. A missing side has no stock
 * record, so it is treated as worse.
 * @param {import('./types.js').StockoutRow | null} a
 * @param {import('./types.js').StockoutRow | null} b
 * @returns {string}
 */
function worseSide(a, b) {
  if (a && b) return a.days < b.days ? 'A' : b.days < a.days ? 'B' : 'tie';
  if (a) return 'B';
  if (b) return 'A';
  return 'tie';
}

/**
 * Compare two facilities, medicine by medicine: stock, days of cover and
 * risk band at each side, and which side is worse off for that medicine.
 * @param {CompareData} data
 * @param {string} facilityAId
 * @param {string} facilityBId
 */
export function compareFacilities(data, facilityAId, facilityBId) {
  const { stockouts } = data;
  /** @type {Map<string, import('./types.js').StockoutRow>} */
  const byPair = new Map();
  for (const r of stockouts) byPair.set(`${r.facilityId}-${r.medicineId}`, r);
  /** @type {Array<{ medicineId: string, medicineName: string, category: string, a: { stock: number, days: number, band: import('./types.js').RiskBand } | null, b: { stock: number, days: number, band: import('./types.js').RiskBand } | null, worse: string }>} */
  const rows = [];
  for (const med of medicineList(stockouts)) {
    const a = byPair.get(`${facilityAId}-${med.medicineId}`) || null;
    const b = byPair.get(`${facilityBId}-${med.medicineId}`) || null;
    const worse = worseSide(a, b);
    rows.push({
      medicineId: med.medicineId,
      medicineName: med.medicineName,
      category: med.category,
      a: a ? { stock: a.stock, days: a.days, band: a.band } : null,
      b: b ? { stock: b.stock, days: b.days, band: b.band } : null,
      worse
    });
  }
  // Worst gap first: the medicines where the two facilities differ most.
  rows.sort((x, y) => {
    const gapX = x.a && x.b ? Math.abs(x.a.days - x.b.days) : Infinity;
    const gapY = y.a && y.b ? Math.abs(y.a.days - y.b.days) : Infinity;
    return gapY - gapX;
  });
  return {
    a: facilitySummary(data, facilityAId),
    b: facilitySummary(data, facilityBId),
    rows
  };
}

/**
 * @param {import('./types.js').StockoutRow[]} stockouts
 * @returns {Array<{ medicineId: string, medicineName: string, category: string }>}
 */
function medicineList(stockouts) {
  /** @type {Map<string, { medicineId: string, medicineName: string, category: string }>} */
  const seen = new Map();
  for (const r of stockouts) {
    if (!seen.has(r.medicineId)) {
      seen.set(r.medicineId, {
        medicineId: r.medicineId,
        medicineName: r.medicineName,
        category: r.category
      });
    }
  }
  return [...seen.values()];
}

/**
 * Compare one medicine across every facility: stock, daily use, days of
 * cover, risk band and expiry risk at each facility. Facilities that do not
 * stock the medicine appear as "not stocked" — a comparison must show both
 * sides, like a diff.
 * @param {{ stockouts: import('./types.js').StockoutRow[], expiry: import('./types.js').ExpiryRow[] }} data
 * @param {string} medicineId
 */
export function compareMedicine(data, medicineId) {
  const { stockouts, expiry } = data;
  const med = medicineById(medicineId);
  // Every facility in the snapshot, whether or not it stocks this medicine.
  // Pair and expiry indexes avoid repeated linear scans for each facility.
  /** @type {Map<string, { facilityId: string, facilityName: string, facilityFullName: string }>} */
  const facilityMap = new Map();
  /** @type {Map<string, import('./types.js').StockoutRow>} */
  const stockoutByPair = new Map();
  for (const r of stockouts) {
    if (!facilityMap.has(r.facilityId)) {
      facilityMap.set(r.facilityId, {
        facilityId: r.facilityId,
        facilityName: r.facilityName,
        facilityFullName: r.facilityFullName
      });
    }
    stockoutByPair.set(`${r.facilityId}|${r.medicineId}`, r);
  }
  /** @type {Map<string, import('./types.js').ExpiryRow[]>} */
  const expiryByPair = new Map();
  for (const row of expiry) {
    const key = `${row.facilityId}|${row.medicineId}`;
    const existing = expiryByPair.get(key);
    if (existing) existing.push(row);
    else expiryByPair.set(key, [row]);
  }
  const rows = [...facilityMap.values()].map((fac) => {
    const r = stockoutByPair.get(`${fac.facilityId}|${medicineId}`);
    if (!r) {
      return {
        ...fac,
        stocked: false,
        stock: 0,
        avgDaily: 0,
        days: Infinity,
        band: /** @type {import('./types.js').RiskBand} */ ('LOW'),
        stockoutDate: '',
        atRiskQty: 0,
        wastageValue: 0
      };
    }
    const atRisk = expiryByPair.get(`${r.facilityId}|${medicineId}`) ?? [];
    return {
      ...fac,
      stocked: true,
      stock: r.stock,
      avgDaily: r.avgDaily,
      days: r.days,
      band: r.band,
      stockoutDate: r.stockoutDate,
      atRiskQty: atRisk.reduce((sum, e) => sum + e.atRiskQty, 0),
      wastageValue: Math.round(atRisk.reduce((sum, e) => sum + e.wastageValue, 0))
    };
  });
  // Least cover first; facilities that do not stock it go last.
  rows.sort((a, b) => {
    if (a.stocked && !b.stocked) return -1;
    if (!a.stocked && b.stocked) return 1;
    if (!a.stocked && !b.stocked) return 0;
    return a.days - b.days;
  });
  return {
    medicineId,
    medicineName: med ? med.name : medicineId,
    rows
  };
}

/**
 * What changes if a transfer proposal is approved: days of cover and risk
 * band at the destination (stock + qty) and at the source (stock - qty),
 * plus the source surplus above its donor buffer before and after.
 * Pure arithmetic on the same stockout rows the engine produced.
 * @param {{ stockouts: import('./types.js').StockoutRow[] }} data
 * @param {import('./types.js').ProposalRow} proposal
 */
export function transferImpact(data, proposal) {
  const { stockouts } = data;
  const stockoutByPair = new Map(
    stockouts.map((row) => [`${row.facilityId}|${row.medicineId}`, row])
  );
  const dest = stockoutByPair.get(`${proposal.toFacilityId}|${proposal.medicineId}`);
  const src = stockoutByPair.get(`${proposal.fromFacilityId}|${proposal.medicineId}`);
  /** @type {{ facilityName: string, daysBefore: number, bandBefore: string, daysAfter: number, bandAfter: string } | null} */
  let destination = null;
  if (dest) {
    const daysAfter = daysToStockout(dest.stock + proposal.qty, dest.avgDaily);
    destination = {
      facilityName: dest.facilityName,
      daysBefore: dest.days,
      bandBefore: dest.band,
      daysAfter,
      bandAfter: riskBand(daysAfter)
    };
  }
  /** @type {{ facilityName: string, daysBefore: number, bandBefore: string, daysAfter: number, bandAfter: string, surplusBefore: number, surplusAfter: number } | null} */
  let source = null;
  if (src) {
    const daysAfter = daysToStockout(src.stock - proposal.qty, src.avgDaily);
    source = {
      facilityName: src.facilityName,
      daysBefore: src.days,
      bandBefore: src.band,
      daysAfter,
      bandAfter: riskBand(daysAfter),
      surplusBefore: Math.floor(src.stock - ENGINE_POLICY.donorBufferDays * src.avgDaily),
      surplusAfter: Math.floor(
        src.stock - proposal.qty - ENGINE_POLICY.donorBufferDays * src.avgDaily
      )
    };
  }
  return {
    proposalId: proposal.id,
    medicineName: proposal.medicineName,
    qty: proposal.qty,
    destination,
    source
  };
}
