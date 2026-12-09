// ---------------------------------------------------------------------------
// MediStock — simulated inventory data (DEMO ONLY, no real patients or stock)
// ---------------------------------------------------------------------------
// Every number the platform shows is computed by the engine from this file.
// Nothing is hardcoded in the UI. The data is deterministic: the same file
// produces the same predictions on every load, so the platform is verifiable.
//
// The brief's worked example is reproduced exactly in the Facility A/B/C
// trio for Medicine X/Y/Z:
//   Medicine X: A=5, B=100, C=20   -> A runs out in 4 days (5 / 1.25 per day)
//   Medicine Y: A=80, B=10, C=15
//   Medicine Z: A=20, B=15, C=120
// ---------------------------------------------------------------------------

import { mulberry32 } from '../services/core.js';

/** @type {import('../services/types.js').Facility[]} */
export const FACILITIES = [
  {
    id: 'FAC-A',
    code: 'A',
    name: 'Facility A',
    fullName: 'District Hospital, Chikkamagaluru',
    type: 'District Hospital',
    lat: 13.3161,
    lng: 75.772
  },
  {
    id: 'FAC-B',
    code: 'B',
    name: 'Facility B',
    fullName: 'Community Health Centre, Kadur',
    type: 'CHC',
    lat: 13.5526,
    lng: 76.0119
  },
  {
    id: 'FAC-C',
    code: 'C',
    name: 'Facility C',
    fullName: 'Primary Health Centre, Tarikere',
    type: 'PHC',
    lat: 13.7246,
    lng: 75.8225
  },
  {
    id: 'FAC-D',
    code: 'D',
    name: 'CHC Sringeri',
    fullName: 'Community Health Centre, Sringeri',
    type: 'CHC',
    lat: 13.4196,
    lng: 75.2503
  },
  {
    id: 'FAC-E',
    code: 'E',
    name: 'PHC Koppa',
    fullName: 'Primary Health Centre, Koppa',
    type: 'PHC',
    lat: 13.535,
    lng: 75.3563
  },
  {
    id: 'FAC-F',
    code: 'F',
    name: 'District Hospital, Hassan',
    fullName: 'District Hospital, Hassan',
    type: 'District Hospital',
    lat: 13.0038,
    lng: 76.1004
  }
];

/** @type {import('../services/types.js').Medicine[]} */
export const MEDICINES = [
  {
    id: 'MED-PAR',
    code: 'PAR',
    name: 'Paracetamol 500mg',
    category: 'Analgesic',
    unitCost: 2,
    leadTimeDays: 5
  },
  {
    id: 'MED-AMX',
    code: 'AMX',
    name: 'Amoxicillin 250mg',
    category: 'Antibiotic',
    unitCost: 8,
    leadTimeDays: 7
  },
  {
    id: 'MED-INS',
    code: 'INS',
    name: 'Insulin Glargine 100IU/ml',
    category: 'Antidiabetic',
    unitCost: 450,
    leadTimeDays: 10
  },
  {
    id: 'MED-ORS',
    code: 'ORS',
    name: 'ORS Sachets',
    category: 'Rehydration',
    unitCost: 15,
    leadTimeDays: 5
  },
  {
    id: 'MED-MET',
    code: 'MET',
    name: 'Metformin 500mg',
    category: 'Antidiabetic',
    unitCost: 3,
    leadTimeDays: 5
  },
  {
    id: 'MED-SAL',
    code: 'SAL',
    name: 'Salbutamol Inhaler 100mcg',
    category: 'Respiratory',
    unitCost: 120,
    leadTimeDays: 7
  },
  {
    id: 'MED-CET',
    code: 'CET',
    name: 'Cetirizine 10mg',
    category: 'Antihistamine',
    unitCost: 2,
    leadTimeDays: 5
  },
  {
    id: 'MED-IFA',
    code: 'IFA',
    name: 'Iron Folic Acid',
    category: 'Supplement',
    unitCost: 1,
    leadTimeDays: 7
  },
  {
    id: 'MED-CEF',
    code: 'CEF',
    name: 'Ceftriaxone 1g',
    category: 'Antibiotic',
    unitCost: 45,
    leadTimeDays: 7
  },
  {
    id: 'MED-OND',
    code: 'OND',
    name: 'Ondansetron 4mg',
    category: 'Antiemetic',
    unitCost: 6,
    leadTimeDays: 5
  },
  {
    id: 'MED-ALB',
    code: 'ALB',
    name: 'Albendazole 400mg',
    category: 'Antiparasitic',
    unitCost: 4,
    leadTimeDays: 7
  },
  {
    id: 'MED-DEX',
    code: 'DEX',
    name: 'Dexamethasone 4mg',
    category: 'Steroid',
    unitCost: 10,
    leadTimeDays: 7
  },
  // The brief's demo trio — keep these names exactly as the brief states them.
  {
    id: 'MED-X',
    code: 'X',
    name: 'Medicine X',
    category: 'Essential — demo trio',
    unitCost: 12,
    leadTimeDays: 7
  },
  {
    id: 'MED-Y',
    code: 'Y',
    name: 'Medicine Y',
    category: 'Essential — demo trio',
    unitCost: 20,
    leadTimeDays: 7
  },
  {
    id: 'MED-Z',
    code: 'Z',
    name: 'Medicine Z',
    category: 'Essential — demo trio',
    unitCost: 8,
    leadTimeDays: 7
  }
];

// 30-day consumption history with an EXACT mean of `avg` units/day.
// A zero-sum delta pattern (6-day cycle, repeated 5x) keeps the mean exact
// while showing realistic day-to-day variation. All values are multiples of
// 0.25, so the mean is exact in floating point too.
/**
 * @param {number} avg
 * @returns {number[]}
 */
export function historyFor(avg) {
  const step = Math.max(0, Math.min(0.5, Math.floor(avg * 0.4 * 4) / 4));
  const mult = [1, -1, 0.5, -0.5, 1, -1];
  const out = [];
  for (let i = 0; i < 30; i++) {
    out.push(Math.round((avg + (mult[i % 6] ?? 0) * step) * 4) / 4);
  }
  return out;
}

/**
 * @param {string} facilityId
 * @param {string} medicineId
 * @param {number} stock
 * @param {number} avg
 * @param {import('../services/types.js').InventoryBatch[]} batches
 * @returns {import('../services/types.js').StockRecord}
 */
function row(facilityId, medicineId, stock, avg, batches) {
  return { facilityId, medicineId, stock, history: historyFor(avg), batches };
}

// --- The brief's worked example, exact numbers (Facility A/B/C x Medicine X/Y/Z) ---
const TRIO_ROWS = [
  // Medicine X: A=5 (runs out in 4 days at 1.25/day), B=100, C=20
  row('FAC-A', 'MED-X', 5, 1.25, [{ batchId: 'AX-101', qty: 5, expiryDays: 60 }]),
  row('FAC-B', 'MED-X', 100, 2.5, [
    { batchId: 'BX-101', qty: 60, expiryDays: 21 },
    { batchId: 'BX-102', qty: 40, expiryDays: 90 }
  ]),
  row('FAC-C', 'MED-X', 20, 2, [{ batchId: 'CX-101', qty: 20, expiryDays: 45 }]),
  // Medicine Y: A=80, B=10, C=15
  row('FAC-A', 'MED-Y', 80, 4, [
    { batchId: 'AY-101', qty: 50, expiryDays: 120 },
    { batchId: 'AY-102', qty: 30, expiryDays: 60 }
  ]),
  row('FAC-B', 'MED-Y', 10, 2, [{ batchId: 'BY-101', qty: 10, expiryDays: 30 }]),
  row('FAC-C', 'MED-Y', 15, 3, [{ batchId: 'CY-101', qty: 15, expiryDays: 75 }]),
  // Medicine Z: A=20, B=15, C=120
  row('FAC-A', 'MED-Z', 20, 2, [{ batchId: 'AZ-101', qty: 20, expiryDays: 50 }]),
  row('FAC-B', 'MED-Z', 15, 3, [{ batchId: 'BZ-101', qty: 15, expiryDays: 40 }]),
  row('FAC-C', 'MED-Z', 120, 4, [
    { batchId: 'CZ-101', qty: 70, expiryDays: 120 },
    { batchId: 'CZ-102', qty: 50, expiryDays: 25 }
  ])
];

// --- The 12 essential medicines across all 6 facilities (seeded, deterministic) ---
function generatedRows() {
  const rand = mulberry32(20261207);
  const realMeds = MEDICINES.slice(0, 12);
  const rows = [];
  const nearExpiry = [10, 14, 21, 28];
  const farExpiry = [45, 60, 90, 120, 180];

  for (const med of realMeds) {
    for (const fac of FACILITIES) {
      const avg = Math.round((2 + rand() * 12) * 4) / 4;
      // Target days-to-stockout: spread across all four risk bands.
      const r = rand();
      let targetDays;
      if (r < 0.12)
        targetDays = 3 + rand() * 2; // CRITICAL
      else if (r < 0.3)
        targetDays = 6 + rand() * 4; // HIGH
      else if (r < 0.55)
        targetDays = 11 + rand() * 9; // MEDIUM
      else targetDays = 21 + rand() * 39; // LOW
      const stock = Math.max(1, Math.round(avg * targetDays));
      const batch1Qty = Math.ceil(stock * 0.6);
      const batch2Qty = stock - batch1Qty;
      // Surplus stock gets a near-expiry batch so expiry risk shows up.
      const expiry1 =
        targetDays > 30
          ? (nearExpiry[Math.floor(rand() * nearExpiry.length)] ?? 28)
          : (farExpiry[Math.floor(rand() * farExpiry.length)] ?? 90);
      const batches = [
        { batchId: `${fac.code}-${med.code}-1`, qty: batch1Qty, expiryDays: expiry1 }
      ];
      if (batch2Qty > 0) {
        batches.push({
          batchId: `${fac.code}-${med.code}-2`,
          qty: batch2Qty,
          expiryDays: 60 + Math.floor(rand() * 121)
        });
      }
      rows.push(row(fac.id, med.id, stock, avg, batches));
    }
  }
  return rows;
}

/** @type {import('../services/types.js').StockRecord[]} */
export const STOCK = [...TRIO_ROWS, ...generatedRows()];

// The shipped dataset is a deterministic demo snapshot. Freeze it so UI or
// engine code cannot accidentally mutate the source of truth at runtime.
for (const facility of FACILITIES) Object.freeze(facility);
for (const medicine of MEDICINES) Object.freeze(medicine);
for (const record of STOCK) {
  for (const batch of record.batches) Object.freeze(batch);
  Object.freeze(record.batches);
  Object.freeze(record.history);
  Object.freeze(record);
}
Object.freeze(FACILITIES);
Object.freeze(MEDICINES);
Object.freeze(STOCK);

// Map indexes keep repeated facility/medicine resolution O(1), matching the
// reference project's indexed-engine practice without changing any result.
const FACILITY_INDEX = new Map(FACILITIES.map((facility) => [facility.id, facility]));
const MEDICINE_INDEX = new Map(MEDICINES.map((medicine) => [medicine.id, medicine]));

/**
 * @param {string} id
 * @returns {import('../services/types.js').Facility | undefined}
 */
export function facilityById(id) {
  return FACILITY_INDEX.get(id);
}

/**
 * @param {string} id
 * @returns {import('../services/types.js').Medicine | undefined}
 */
export function medicineById(id) {
  return MEDICINE_INDEX.get(id);
}
