/**
 * @file compare.js
 * Compare — GitHub-style comparison for supply data. Pure functions over the
 * engine output (analyseAll). Nothing here changes the engine or any number;
 * every value is recomputed from the same stockout, expiry and proposal rows
 * the other pages show.
 */
import { riskBand, daysToStockout } from './core.js';
import { medicineById } from '../data/index.js';

/**
 * Summarise one facility for a side-by-side comparison.
 * @param data - { stockouts, expiry, proposals }
 * @param {string} facilityId
 */
export function facilitySummary(data, facilityId) {
  const { stockouts, expiry, proposals } = data;
  const rows = stockouts.filter((r) => r.facilityId === facilityId);
  const exp = expiry.filter((e) => e.facilityId === facilityId);
  return {
    facilityId,
    critical: rows.filter((r) => r.band === 'CRITICAL').length,
    high: rows.filter((r) => r.band === 'HIGH').length,
    predicted: rows.filter((r) => r.band === 'CRITICAL' || r.band === 'HIGH').length,
    expiringBatches: exp.length,
    wastageValue: Math.round(exp.reduce((sum, e) => sum + e.wastageValue, 0)),
    transfersOut: proposals.filter(
      (p) => p.fromFacilityId === facilityId && p.status === 'PENDING'
    ).length,
    transfersIn: proposals.filter(
      (p) => p.toFacilityId === facilityId && p.status === 'PENDING'
    ).length
  };
}

/**
 * Compare two facilities, medicine by medicine: stock, days of cover and
 * risk band at each side, and which side is worse off for that medicine.
 * @param data - { stockouts, expiry, proposals }
 * @param {string} facilityAId
 * @param {string} facilityBId
 */
export function compareFacilities(data, facilityAId, facilityBId) {
  const { stockouts } = data;
  const byPair = new Map();
  for (const r of stockouts) byPair.set(`${r.facilityId}-${r.medicineId}`, r);
  const rows = [];
  for (const med of medicineList(stockouts)) {
    const a = byPair.get(`${facilityAId}-${med.medicineId}`) || null;
    const b = byPair.get(`${facilityBId}-${med.medicineId}`) || null;
    let worse = 'tie';
    if (a && b) worse = a.days < b.days ? 'A' : b.days < a.days ? 'B' : 'tie';
    else if (a) worse = 'B'; // missing side has no stock record — treat as worse
    else if (b) worse = 'A';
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

function medicineList(stockouts) {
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
 * @param data - { stockouts, expiry }
 * @param {string} medicineId
 */
export function compareMedicine(data, medicineId) {
  const { stockouts, expiry } = data;
  const med = medicineById(medicineId);
  // Every facility in the snapshot, whether or not it stocks this medicine.
  const facilityMap = new Map();
  for (const r of stockouts) {
    if (!facilityMap.has(r.facilityId)) {
      facilityMap.set(r.facilityId, {
        facilityId: r.facilityId,
        facilityName: r.facilityName,
        facilityFullName: r.facilityFullName
      });
    }
  }
  const rows = [...facilityMap.values()].map((fac) => {
    const r = stockouts.find(
      (x) => x.medicineId === medicineId && x.facilityId === fac.facilityId
    );
    if (!r) {
      return { ...fac, stocked: false };
    }
    const atRisk = expiry.filter(
      (e) => e.medicineId === medicineId && e.facilityId === r.facilityId
    );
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
 * plus the source surplus above its 30-day buffer before and after.
 * Pure arithmetic on the same stockout rows the engine produced.
 * @param data - { stockouts }
 * @param {{ id: string, medicineId: string, medicineName: string, fromFacilityId: string, toFacilityId: string, qty: number }} proposal - a proposal row from matchRedistribution
 */
export function transferImpact(data, proposal) {
  const { stockouts } = data;
  const dest = stockouts.find(
    (r) => r.facilityId === proposal.toFacilityId && r.medicineId === proposal.medicineId
  );
  const src = stockouts.find(
    (r) => r.facilityId === proposal.fromFacilityId && r.medicineId === proposal.medicineId
  );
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
      surplusBefore: Math.floor(src.stock - 30 * src.avgDaily),
      surplusAfter: Math.floor(src.stock - proposal.qty - 30 * src.avgDaily)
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
