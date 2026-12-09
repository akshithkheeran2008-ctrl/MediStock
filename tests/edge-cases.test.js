import { describe, it, expect } from 'vitest';
import { daysToStockout, mean, riskBand } from '../src/services/core.js';
import { analyseStockouts } from '../src/services/stockout.js';
import { analyseExpiry } from '../src/services/expiry.js';
import { analyseAll } from '../src/services/index.js';
import { STOCK, facilityById, medicineById } from '../src/data/index.js';
import { historyFor } from '../src/data/inventory.js';

// Engine edge cases — hostile and degenerate inputs the shipped data never
// contains. Every test here runs the real engine functions; nothing is
// mocked and no failure is papered over.

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function stockRow(overrides = {}) {
  return {
    facilityId: 'FAC-A',
    medicineId: 'MED-X',
    stock: 5,
    history: historyFor(1.25),
    batches: [{ batchId: 'AX-101', qty: 5, expiryDays: 60 }],
    ...overrides
  };
}

/** Loads the validateStock contract; fails the test with a clear message if
 *  the feature has not landed yet instead of silently skipping it. */
async function loadValidateStock() {
  const core = await import('../src/services/core.js');
  if (typeof core.validateStock !== 'function') {
    throw new Error(
      'CONTRACT NOT IMPLEMENTED: src/services/core.js does not export validateStock(stock). ' +
        'Expected an array of { row, issue } findings.'
    );
  }
  return core.validateStock;
}

/** Loads the projectedImpact contract; same fail-loud behaviour. */
async function loadProjectedImpact() {
  let mod;
  try {
    mod = await import('../src/services/impact.js');
  } catch (e) {
    throw new Error(
      `CONTRACT NOT IMPLEMENTED: src/services/impact.js is missing (${e.message}). ` +
        'Expected projectedImpact({ stockouts, expiry, proposals }).'
    );
  }
  if (typeof mod.projectedImpact !== 'function') {
    throw new Error(
      'CONTRACT NOT IMPLEMENTED: src/services/impact.js does not export projectedImpact.'
    );
  }
  return mod.projectedImpact;
}

/** Every finding must carry a row reference and a non-empty issue string,
 *  and at least one finding must identify the offending row with an issue
 *  matching `pattern`. The row reference may be an index, the row object, or
 *  the "FACILITY / MEDICINE" label the implementation uses. */
function expectFinding(findings, stock, index, pattern) {
  expect(Array.isArray(findings)).toBe(true);
  for (const f of findings) {
    expect(f, 'every finding must be an object with row + issue').toEqual(
      expect.objectContaining({ row: expect.anything(), issue: expect.any(String) })
    );
    expect(f.issue.length).toBeGreaterThan(0);
  }
  const label = `${stock[index].facilityId} / ${stock[index].medicineId}`;
  const hit = findings.find((f) => {
    const rowMatches =
      f.row === index ||
      f.row === stock[index] ||
      f.row === label ||
      (f.row &&
        typeof f.row === 'object' &&
        f.row.facilityId === stock[index].facilityId &&
        f.row.medicineId === stock[index].medicineId);
    return rowMatches && pattern.test(f.issue);
  });
  expect(
    hit,
    `expected a finding for row ${index} matching ${pattern}; got ${JSON.stringify(findings)}`
  ).toBeDefined();
}

// ---------------------------------------------------------------------------
// daysToStockout — negative stock clamps to 0
// ---------------------------------------------------------------------------

describe('daysToStockout edge cases', () => {
  it('clamps negative stock to 0 days instead of returning a negative number', () => {
    expect(daysToStockout(-5, 1.25)).toBe(0);
    expect(daysToStockout(-0.5, 2)).toBe(0);
    expect(daysToStockout(-100, 0.25)).toBe(0);
  });

  it('zero stock is 0 days, zero/negative consumption is Infinity (unchanged)', () => {
    expect(daysToStockout(0, 1.25)).toBe(0);
    expect(daysToStockout(5, 0)).toBe(Infinity);
    expect(daysToStockout(5, -1)).toBe(Infinity);
  });

  it('normal arithmetic is untouched by the clamp', () => {
    expect(daysToStockout(5, 1.25)).toBe(4);
    expect(daysToStockout(100, 2.5)).toBe(40);
  });
});

// ---------------------------------------------------------------------------
// analyseStockouts — empty history, zero consumption, unknown references
// ---------------------------------------------------------------------------

describe('analyseStockouts edge cases', () => {
  it('empty history means avgDaily 0, days Infinity, band LOW', () => {
    const rows = analyseStockouts([stockRow({ stock: 10, history: [] })]);
    expect(rows).toHaveLength(1);
    expect(rows[0].avgDaily).toBe(0);
    expect(rows[0].days).toBe(Infinity);
    expect(rows[0].band).toBe('LOW');
  });

  it('zero consumption (all-zero history) also means Infinity days / LOW', () => {
    const rows = analyseStockouts([stockRow({ stock: 10, history: Array(30).fill(0) })]);
    expect(rows).toHaveLength(1);
    expect(rows[0].avgDaily).toBe(0);
    expect(rows[0].days).toBe(Infinity);
    expect(rows[0].band).toBe('LOW');
  });

  it('negative stock clamps to 0 days and the CRITICAL band', () => {
    const rows = analyseStockouts([stockRow({ stock: -5 })]);
    expect(rows).toHaveLength(1);
    expect(rows[0].days).toBe(0);
    expect(rows[0].band).toBe('CRITICAL');
  });

  it('skips rows whose facility is unknown', () => {
    const bad = stockRow({ facilityId: 'FAC-ZZZ' });
    const rows = analyseStockouts([stockRow(), bad]);
    expect(rows).toHaveLength(1);
    expect(rows[0].facilityId).toBe('FAC-A');
  });

  it('skips rows whose medicine is unknown', () => {
    const bad = stockRow({ medicineId: 'MED-ZZZ' });
    const rows = analyseStockouts([stockRow(), bad]);
    expect(rows).toHaveLength(1);
    expect(rows[0].medicineId).toBe('MED-X');
  });

  it('skips rows where both facility and medicine are unknown', () => {
    const bad = stockRow({ facilityId: 'FAC-ZZZ', medicineId: 'MED-ZZZ' });
    expect(analyseStockouts([bad])).toHaveLength(0);
  });

  it('does not crash on duplicate facility+medicine rows', () => {
    const rows = analyseStockouts([stockRow(), stockRow()]);
    expect(rows).toHaveLength(2);
    expect(rows[0].days).toBe(rows[1].days);
  });

  it('negative consumption in history yields avgDaily <= 0, so days is Infinity', () => {
    const history = Array(30).fill(-1);
    const rows = analyseStockouts([stockRow({ stock: 10, history })]);
    expect(rows).toHaveLength(1);
    expect(mean(history)).toBe(-1);
    expect(rows[0].days).toBe(Infinity);
    expect(rows[0].band).toBe('LOW');
  });

  it('rows stay sorted most-urgent-first even with degenerate rows mixed in', () => {
    const rows = analyseStockouts([
      stockRow({ stock: 10, history: [] }), // Infinity days
      stockRow({ stock: 5 }), // 4 days
      stockRow({ facilityId: 'FAC-B', stock: 100, history: historyFor(2.5) }) // 40 days
    ]);
    const days = rows.map((r) => r.days);
    expect(days).toEqual([...days].sort((a, b) => a - b));
    expect(rows[0].days).toBe(4);
  });
});

// ---------------------------------------------------------------------------
// analyseExpiry — negative batch qty / expiryDays clamp to 0
// ---------------------------------------------------------------------------

describe('analyseExpiry edge cases', () => {
  it('clamps a negative batch qty to 0', () => {
    const rows = analyseExpiry(
      [stockRow({ batches: [{ batchId: 'NEG-QTY', qty: -10, expiryDays: 5 }] })],
      []
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].qty).toBe(0);
    expect(rows[0].atRiskQty).toBe(0);
    expect(rows[0].wastageValue).toBe(0);
  });

  it('clamps negative expiryDays to 0 (expiry today, not in the past)', () => {
    const rows = analyseExpiry(
      [stockRow({ batches: [{ batchId: 'NEG-EXP', qty: 10, expiryDays: -5 }] })],
      []
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].expiryDays).toBe(0);
    // With 0 days to expiry nothing can be consumed: all 10 units are at risk.
    expect(rows[0].atRiskQty).toBe(10);
    expect(rows[0].expiryDate).toBe('2026-12-07');
  });

  it('skips rows whose facility or medicine is unknown', () => {
    const bad = stockRow({ facilityId: 'FAC-ZZZ' });
    expect(analyseExpiry([bad], [])).toHaveLength(0);
  });

  it('handles duplicate batch ids without crashing — one row per batch', () => {
    const rows = analyseExpiry(
      [
        stockRow({
          batches: [
            { batchId: 'DUP-1', qty: 10, expiryDays: 5 },
            { batchId: 'DUP-1', qty: 10, expiryDays: 5 }
          ]
        })
      ],
      []
    );
    expect(rows).toHaveLength(2);
    expect(rows[0].batchId).toBe('DUP-1');
    expect(rows[1].batchId).toBe('DUP-1');
  });

  it('a batch expiring in more than 30 days is still ignored', () => {
    const rows = analyseExpiry(
      [stockRow({ batches: [{ batchId: 'FAR-1', qty: 500, expiryDays: 31 }] })],
      []
    );
    expect(rows).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// validateStock — the engine validation contract
// ---------------------------------------------------------------------------

describe('validateStock', () => {
  it('returns no findings for the shipped data', async () => {
    const validateStock = await loadValidateStock();
    expect(validateStock(STOCK)).toEqual([]);
  });

  it('flags an empty history', async () => {
    const validateStock = await loadValidateStock();
    const stock = [stockRow({ history: [] })];
    expectFinding(validateStock(stock), stock, 0, /history/i);
  });

  it('flags negative stock', async () => {
    const validateStock = await loadValidateStock();
    const stock = [stockRow({ stock: -3 })];
    expectFinding(validateStock(stock), stock, 0, /stock/i);
  });

  it('flags negative consumption in the history', async () => {
    const validateStock = await loadValidateStock();
    const history = [...historyFor(1.25)];
    history[4] = -2;
    const stock = [stockRow({ history })];
    expectFinding(validateStock(stock), stock, 0, /consumption/i);
  });

  it('flags an unknown facility', async () => {
    const validateStock = await loadValidateStock();
    const stock = [stockRow({ facilityId: 'FAC-ZZZ' })];
    expectFinding(validateStock(stock), stock, 0, /facility|unknown/i);
  });

  it('flags an unknown medicine', async () => {
    const validateStock = await loadValidateStock();
    const stock = [stockRow({ medicineId: 'MED-ZZZ' })];
    expectFinding(validateStock(stock), stock, 0, /medicine|unknown/i);
  });

  it('flags duplicate facility+medicine rows', async () => {
    const validateStock = await loadValidateStock();
    const stock = [stockRow(), stockRow()];
    expectFinding(validateStock(stock), stock, 1, /duplicate/i);
  });

  it('flags a negative batch qty', async () => {
    const validateStock = await loadValidateStock();
    const stock = [stockRow({ batches: [{ batchId: 'NEG-QTY', qty: -4, expiryDays: 5 }] })];
    expectFinding(validateStock(stock), stock, 0, /batch|qty|quantity/i);
  });

  it('flags negative expiryDays on a batch', async () => {
    const validateStock = await loadValidateStock();
    const stock = [stockRow({ batches: [{ batchId: 'NEG-EXP', qty: 5, expiryDays: -2 }] })];
    expectFinding(validateStock(stock), stock, 0, /expir(y|ation)|expiryDays/i);
  });

  it('reports each problem on the row it belongs to', async () => {
    const validateStock = await loadValidateStock();
    // Distinct facilities so the "FACILITY / MEDICINE" row label can tell
    // the rows apart.
    const stock = [
      stockRow(),
      stockRow({ facilityId: 'FAC-B', stock: -1 }),
      stockRow({ facilityId: 'FAC-C', history: [] })
    ];
    const findings = validateStock(stock);
    expect(findings.length).toBeGreaterThanOrEqual(2);
    const rows = findings.map((f) => f.row);
    expect(rows).toContain('FAC-B / MED-X');
    expect(rows).toContain('FAC-C / MED-X');
    // No finding may blame the clean first row.
    expect(rows).not.toContain('FAC-A / MED-X');
  });
});

// ---------------------------------------------------------------------------
// projectedImpact — impact metrics over PENDING proposals only
// ---------------------------------------------------------------------------
// Interpretation of the contract (documented here so a mismatch is visible
// rather than silent): transfers = count of PENDING proposals;
// daysCoverGained = sum over pending proposals of (destination daysAfter -
// daysBefore) from transferImpact, rounded to 1 decimal by the
// implementation; criticalResolved = pending proposals whose destination
// moves out of the CRITICAL band; wastage avoided = sum over pending
// proposals of min(qty, at-risk qty of the source batch) x the medicine's
// unit cost (units and value reported separately).

describe('projectedImpact', () => {
  it('returns the seven contracted fields for the shipped data', async () => {
    const projectedImpact = await loadProjectedImpact();
    const { stockouts, expiry, proposals } = analyseAll();
    const impact = projectedImpact({ stockouts, expiry, proposals });
    expect(Object.keys(impact).sort()).toEqual(
      [
        'arrivingBeforeStockout',
        'criticalResolved',
        'feasibleTransfers',
        'lateTransfers',
        'daysCoverGained',
        'totalTransportHours',
        'transfers',
        'wastageAvoidedUnits',
        'wastageAvoidedValue'
      ].sort()
    );
    expect(impact.transfers).toBe(23);
    // Raw sum of per-proposal gains is 241.15; the implementation rounds
    // the total to 1 decimal (241.15 in binary rounds down to 241.1).
    expect(impact.daysCoverGained).toBe(241.1);
    expect(impact.criticalResolved).toBe(10);
    expect(impact.wastageAvoidedUnits).toBeCloseTo(939.75, 1);
    expect(impact.wastageAvoidedValue).toBeCloseTo(25737, 0);
  });

  it('computes the TRF-004 impact exactly: 4.0 -> 20.8 days, 7.5 units saved', async () => {
    const projectedImpact = await loadProjectedImpact();
    const { stockouts, expiry, proposals } = analyseAll();
    const trf004 = proposals.find((p) => p.id === 'TRF-004');
    const impact = projectedImpact({ stockouts, expiry, proposals: [trf004] });
    expect(impact.transfers).toBe(1);
    // Destination: 4.0 -> 20.8 days, CRITICAL -> LOW.
    expect(impact.daysCoverGained).toBeCloseTo(16.8, 5);
    expect(impact.criticalResolved).toBe(1);
    // Source batch BX-101 has 7.5 units at risk; qty 21, so 7.5 units saved
    // at Medicine X's unit cost of 12.
    expect(impact.wastageAvoidedUnits).toBeCloseTo(7.5, 5);
    expect(impact.wastageAvoidedValue).toBeCloseTo(90, 5);
  });

  it('counts PENDING proposals only — an approved proposal drops out', async () => {
    const projectedImpact = await loadProjectedImpact();
    const { stockouts, expiry, proposals } = analyseAll();
    const before = projectedImpact({ stockouts, expiry, proposals });
    const after = projectedImpact({
      stockouts,
      expiry,
      proposals: proposals.map((p) => (p.id === 'TRF-004' ? { ...p, status: 'APPROVED' } : p))
    });
    expect(after.transfers).toBe(before.transfers - 1);
    expect(after.daysCoverGained).toBeCloseTo(before.daysCoverGained - 16.8, 1);
    expect(after.criticalResolved).toBe(before.criticalResolved - 1);
    expect(after.wastageAvoidedUnits).toBeCloseTo(before.wastageAvoidedUnits - 7.5, 1);
    expect(after.wastageAvoidedValue).toBeCloseTo(before.wastageAvoidedValue - 90, 0);
  });

  it('returns all zeros when nothing is pending', async () => {
    const projectedImpact = await loadProjectedImpact();
    const { stockouts, expiry } = analyseAll();
    expect(projectedImpact({ stockouts, expiry, proposals: [] })).toEqual({
      transfers: 0,
      daysCoverGained: 0,
      criticalResolved: 0,
      wastageAvoidedValue: 0,
      wastageAvoidedUnits: 0,
      arrivingBeforeStockout: 0,
      feasibleTransfers: 0,
      lateTransfers: 0,
      totalTransportHours: 0
    });
  });
});

// ---------------------------------------------------------------------------
// analyseAll determinism on the shipped data
// ---------------------------------------------------------------------------

describe('analyseAll determinism on the shipped data', () => {
  it('two runs produce byte-identical engine output', () => {
    const a = analyseAll();
    const b = analyseAll();
    expect(JSON.stringify(a.stockouts)).toBe(JSON.stringify(b.stockouts));
    expect(JSON.stringify(a.expiry)).toBe(JSON.stringify(b.expiry));
    expect(JSON.stringify(a.proposals)).toBe(JSON.stringify(b.proposals));
    expect(JSON.stringify(a.procurement)).toBe(JSON.stringify(b.procurement));
    expect(JSON.stringify(a.decisions)).toBe(JSON.stringify(b.decisions));
    expect(a.auditLog.map((e) => e.hash)).toEqual(b.auditLog.map((e) => e.hash));
  });

  it('analyseAll(STOCK) equals the default analyseAll()', () => {
    const a = analyseAll(STOCK);
    const b = analyseAll();
    expect(JSON.stringify(a.stockouts)).toBe(JSON.stringify(b.stockouts));
    expect(a.auditLog.map((e) => e.hash)).toEqual(b.auditLog.map((e) => e.hash));
  });

  it('covers all 81 shipped pairs and every row resolves to a known facility + medicine', () => {
    const { stockouts } = analyseAll();
    expect(stockouts).toHaveLength(81);
    expect(stockouts).toHaveLength(STOCK.length);
    for (const r of stockouts) {
      expect(facilityById(r.facilityId)).toBeDefined();
      expect(medicineById(r.medicineId)).toBeDefined();
      expect(riskBand(r.days)).toBe(r.band);
    }
  });
});
