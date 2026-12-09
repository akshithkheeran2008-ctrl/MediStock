// MediStock headless verification — no browser needed.
// Imports the engine + data directly (pure ESM, no JSX, no JSON imports).
// Exits non-zero if any check fails.
import { STOCK, FACILITIES, MEDICINES } from '../src/data/index.js';
import {
  analyseAll,
  sha256,
  verifyChain,
  projectedImpact,
  validateStock
} from '../src/services/index.js';
import { mean, daysToStockout, addDays, SIM_DATE, riskBand } from '../src/services/core.js';

let failures = 0;
function check(name, cond, detail = '') {
  if (cond) {
    console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failures += 1;
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const analysis = analyseAll();
const { stockouts, expiry, proposals, procurement, decisions, auditLog, kpis } = analysis;

// --- (0) SHA-256 self-test against the standard vector ---
check(
  "sha256('abc') matches the FIPS 180-4 test vector",
  sha256('abc') === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
);

// --- Brief's worked example: exact numbers in the raw data ---
function stockOf(fac, med) {
  return STOCK.find((s) => s.facilityId === fac && s.medicineId === med);
}
check(
  'Medicine X stocks are 5 / 100 / 20',
  stockOf('FAC-A', 'MED-X').stock === 5 &&
    stockOf('FAC-B', 'MED-X').stock === 100 &&
    stockOf('FAC-C', 'MED-X').stock === 20
);
check(
  'Medicine Y stocks are 80 / 10 / 15',
  stockOf('FAC-A', 'MED-Y').stock === 80 &&
    stockOf('FAC-B', 'MED-Y').stock === 10 &&
    stockOf('FAC-C', 'MED-Y').stock === 15
);
check(
  'Medicine Z stocks are 20 / 15 / 120',
  stockOf('FAC-A', 'MED-Z').stock === 20 &&
    stockOf('FAC-B', 'MED-Z').stock === 15 &&
    stockOf('FAC-C', 'MED-Z').stock === 120
);

// --- (a) Facility A Medicine X days-to-stockout == 4 ---
const xA = stockouts.find((r) => r.facilityId === 'FAC-A' && r.medicineId === 'MED-X');
check(
  'Facility A Medicine X days-to-stockout == 4',
  Math.abs(xA.days - 4) < 1e-9,
  `days=${xA.days}, avg=${xA.avgDaily}/day, stock=${xA.stock}`
);
check('Facility A Medicine X is CRITICAL', xA.band === 'CRITICAL', `band=${xA.band}`);

// Facility B Medicine X: some stock may expire before being consumed.
const xBExpiry = expiry.find(
  (e) => e.facilityId === 'FAC-B' && e.medicineId === 'MED-X' && e.batchId === 'BX-101'
);
check(
  'Facility B Medicine X batch BX-101 has stock at risk of expiry',
  !!xBExpiry && xBExpiry.atRiskQty > 0,
  xBExpiry
    ? `atRisk=${xBExpiry.atRiskQty} units, wastage=${xBExpiry.wastageValue}`
    : 'batch not found'
);

// --- (b) Redistribution proposal from Facility B for Medicine X ---
const xProposals = proposals.filter(
  (p) => p.medicineId === 'MED-X' && p.fromFacilityId === 'FAC-B'
);
check(
  'At least one redistribution proposal from Facility B for Medicine X',
  xProposals.length >= 1,
  xProposals.map((p) => `${p.id}: ${p.qty} units → ${p.toFacilityName} (${p.status})`).join('; ')
);
const xToA = xProposals.find((p) => p.toFacilityId === 'FAC-A');
check(
  'A Medicine X proposal targets Facility A',
  !!xToA,
  xToA ? `${xToA.id}, qty=${xToA.qty}` : 'none'
);
check(
  'All proposals start PENDING',
  proposals.every((p) => p.status === 'PENDING'),
  `${proposals.length} proposals`
);

// --- (c) Audit hash chain verifies intact ---
const chain = verifyChain(auditLog);
check(
  'Audit hash chain verifies intact',
  chain.intact,
  `${auditLog.length} entries` + (chain.intact ? '' : ` — ${chain.reason}`)
);
const tampered = auditLog.map((e) => ({ ...e }));
tampered[2] = { ...tampered[2], action: 'Tampered action' };
check('Tampered chain is detected as broken', !verifyChain(tampered).intact, 'mutated entry #3');

// --- (d) Procurement recommendations: qty > 0 and dates computed correctly ---
let procOk = true;
let procDetail = '';
for (const p of procurement) {
  if (p.qty <= 0) {
    procOk = false;
    procDetail = `${p.medicineName} @ ${p.facilityName} has qty ${p.qty}`;
    break;
  }
  const expectedArrival = addDays(SIM_DATE, p.leadTimeDays);
  const expectedStockout = addDays(SIM_DATE, Math.floor(p.daysToStockout));
  if (p.arrivalDate !== expectedArrival || p.stockoutDate !== expectedStockout) {
    procOk = false;
    procDetail = `${p.medicineName} @ ${p.facilityName}: arrival ${p.arrivalDate} (expected ${expectedArrival}), stockout ${p.stockoutDate} (expected ${expectedStockout})`;
    break;
  }
  if (p.arrivesAfterStockout !== p.arrivalDate > p.stockoutDate) {
    procOk = false;
    procDetail = `${p.medicineName} @ ${p.facilityName}: arrivesAfterStockout flag wrong`;
    break;
  }
}
check(
  'Every procurement recommendation has qty > 0 and correct arrival/stockout dates',
  procOk && procurement.length > 0,
  `${procurement.length} recommendations` + (procOk ? '' : ` — ${procDetail}`)
);

// --- (e) No hardcoded verdicts: recompute everything independently from raw data ---
let engineOk = true;
let engineDetail = '';
for (const r of stockouts) {
  const row = stockOf(r.facilityId, r.medicineId);
  const avg = mean(row.history);
  const days = daysToStockout(row.stock, avg);
  if (Math.abs(days - r.days) > 1e-9 || riskBand(days) !== r.band) {
    engineOk = false;
    engineDetail = `${r.medicineName} @ ${r.facilityName}: days ${r.days} vs recomputed ${days}`;
    break;
  }
}
check(
  'Every stockout row recomputes exactly from raw history + stock',
  engineOk,
  engineDetail || `${stockouts.length} pairs`
);

let expiryOk = true;
let expiryDetail = '';
for (const e of expiry) {
  const row = stockOf(e.facilityId, e.medicineId);
  const avg = mean(row.history);
  const batch = row.batches.find((b) => b.batchId === e.batchId);
  const atRisk = Math.max(0, Math.round((batch.qty - avg * batch.expiryDays) * 100) / 100);
  if (Math.abs(atRisk - e.atRiskQty) > 1e-9) {
    expiryOk = false;
    expiryDetail = `${e.batchId}: atRisk ${e.atRiskQty} vs recomputed ${atRisk}`;
    break;
  }
}
check(
  'Every expiry row recomputes exactly from raw batches + history',
  expiryOk,
  expiryDetail || `${expiry.length} batches`
);

const recomputedCritical = stockouts.filter((r) => r.band === 'CRITICAL').length;
const recomputedHigh = stockouts.filter((r) => r.band === 'CRITICAL' || r.band === 'HIGH').length;
check(
  'Dashboard KPIs recompute from the engine output',
  kpis.criticalCount === recomputedCritical &&
    kpis.predictedStockouts === recomputedHigh &&
    kpis.transfersProposed === proposals.length &&
    kpis.procurementNeeded === procurement.length,
  `critical=${kpis.criticalCount}, predicted=${kpis.predictedStockouts}, transfers=${kpis.transfersProposed}, orders=${kpis.procurementNeeded}`
);

// Engine functions are pure: same input gives the same output.
const again = analyseAll();
check(
  'Engine is deterministic (analyseAll twice gives identical results)',
  JSON.stringify(again.stockouts.map((r) => r.days)) ===
    JSON.stringify(stockouts.map((r) => r.days)) &&
    JSON.stringify(again.auditLog.map((e) => e.hash)) ===
      JSON.stringify(auditLog.map((e) => e.hash))
);

// Sanity: pages have content to show.
check('Decisions were generated', decisions.length > 0, `${decisions.length} decision cards`);
check(
  'Stockout table covers all pairs',
  stockouts.length === STOCK.length,
  `${stockouts.length} pairs`
);
check(
  'Facilities and medicines are all referenced',
  FACILITIES.length === 6 && MEDICINES.length === 15,
  `${FACILITIES.length} facilities, ${MEDICINES.length} medicines`
);

// Projected impact is computed from the same engine rows, never estimated.
const impact = projectedImpact({ stockouts, expiry, proposals });
check(
  'Projected impact covers every pending transfer',
  impact.transfers === proposals.filter((p) => p.status === 'PENDING').length,
  `${impact.transfers} pending transfers`
);
check(
  'Projected impact numbers are finite and non-negative',
  Number.isFinite(impact.daysCoverGained) &&
    impact.daysCoverGained >= 0 &&
    impact.criticalResolved >= 0 &&
    impact.wastageAvoidedValue >= 0 &&
    impact.wastageAvoidedUnits >= 0,
  `+${impact.daysCoverGained} days cover, ${impact.criticalResolved} critical resolved, ₹${impact.wastageAvoidedValue} wastage avoided`
);

// The shipped simulated data is clean — validation finds nothing.
check('Simulated inventory passes validation', validateStock(STOCK).length === 0, '0 issues');

console.log(
  `\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`} — ${stockouts.length} stockout rows, ${expiry.length} expiry rows, ${proposals.length} proposals, ${procurement.length} procurement rows, ${auditLog.length} audit entries`
);
process.exit(failures === 0 ? 0 : 1);
