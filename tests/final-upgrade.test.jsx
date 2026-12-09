import { describe, it, expect, beforeEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { AppProvider, useSupply, useUi } from '../src/context/AppContext.jsx';
import Simulation from '../src/pages/Simulation.jsx';
import Network from '../src/pages/Network.jsx';
import { STOCK } from '../src/data/index.js';
import { analyseAll } from '../src/services/index.js';
import { cloneInventory, executeTransfer, validateTransfer } from '../src/services/transactions.js';
import { runScenario } from '../src/services/simulation.js';
import { hasPermission, validateProductionEnv, PERMISSIONS } from '../src/backend/contracts.js';

const record = (stock, facilityId, medicineId) =>
  stock.find((r) => r.facilityId === facilityId && r.medicineId === medicineId);
const trf004 = () => analyseAll().proposals.find((p) => p.id === 'TRF-004');

describe('inventory transaction engine', () => {
  it('executes TRF-004 atomically: donor 100->79, receiver 5->26, seed unchanged', () => {
    const before = JSON.stringify(STOCK);
    const result = executeTransfer({ stock: STOCK, proposal: trf004() });
    expect(result.ok).toBe(true);
    expect(record(result.stock, 'FAC-B', 'MED-X').stock).toBe(79);
    expect(record(result.stock, 'FAC-A', 'MED-X').stock).toBe(26);
    expect(JSON.stringify(STOCK)).toBe(before);
    expect(record(STOCK, 'FAC-A', 'MED-X').stock).toBe(5);
  });

  it('preserves FEFO batch quantities and expiry with unique receiver batch ids', () => {
    const result = executeTransfer({ stock: STOCK, proposal: trf004() });
    expect(result.allocations).toEqual([
      {
        sourceBatchId: 'BX-101',
        receiverBatchId: 'BX-101-TX-TRF-004',
        qty: 21,
        expiryDays: 21
      }
    ]);
    const receiver = record(result.stock, 'FAC-A', 'MED-X');
    expect(receiver.batches).toContainEqual({
      batchId: 'BX-101-TX-TRF-004',
      qty: 21,
      expiryDays: 21
    });
    const allIds = result.stock.flatMap((r) => r.batches.map((b) => b.batchId));
    expect(new Set(allIds).size).toBe(allIds.length);
    for (const r of result.stock) {
      expect(r.batches.reduce((s, b) => s + b.qty, 0)).toBe(r.stock);
      expect(r.stock).toBeGreaterThanOrEqual(0);
    }
  });

  it('blocks duplicate execution by id, signature and non-pending status', () => {
    const proposal = trf004();
    const first = executeTransfer({ stock: STOCK, proposal });
    const dup = executeTransfer({
      stock: first.stock,
      proposal,
      executedIds: first.executedIds
    });
    expect(dup.ok).toBe(false);
    expect(dup.code).toBe('DUPLICATE_EXECUTION');
    expect(dup.stock).toBe(first.stock);
    const approved = executeTransfer({ stock: STOCK, proposal: first.proposal });
    expect(approved.ok).toBe(false);
    expect(approved.code).toBe('NOT_PENDING');
  });

  it('rejects insufficient stock and invalid quantities without mutating inventory', () => {
    const stock = cloneInventory(STOCK);
    record(stock, 'FAC-B', 'MED-X').stock = 10;
    record(stock, 'FAC-B', 'MED-X').batches = [{ batchId: 'BX-101', qty: 10, expiryDays: 21 }];
    const snapshot = JSON.stringify(stock);
    const result = executeTransfer({ stock, proposal: trf004() });
    expect(result.ok).toBe(false);
    expect(result.code).toBe('INSUFFICIENT_STOCK');
    expect(result.stock).toBe(stock);
    expect(JSON.stringify(stock)).toBe(snapshot);
    expect(validateTransfer(STOCK, { ...trf004(), qty: 0 }).ok).toBe(false);
    expect(validateTransfer(STOCK, { ...trf004(), qty: 2.5 }).ok).toBe(false);
    expect(validateTransfer(STOCK, { ...trf004(), qty: -5 }).ok).toBe(false);
    expect(validateTransfer(null, trf004()).ok).toBe(false);
    expect(validateTransfer(STOCK, null).ok).toBe(false);
  });

  it('recalculates intelligence after execution (critical 15->14, A Medicine X LOW)', () => {
    const result = executeTransfer({ stock: STOCK, proposal: trf004() });
    const after = analyseAll(result.stock);
    expect(after.kpis.criticalCount).toBe(14);
    expect(after.kpis.predictedStockouts).toBe(30);
    const ax = after.stockouts.find((r) => r.facilityId === 'FAC-A' && r.medicineId === 'MED-X');
    expect(ax.days).toBeCloseTo(20.8, 5);
    expect(ax.band).toBe('LOW');
    expect(after.proposals).toHaveLength(22);
    expect(after.validationIssues).toEqual([]);
  });
});

let probe = null;
function Probe() {
  probe = { supply: useSupply(), ui: useUi() };
  return null;
}
function mountProbe() {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => {
    root.render(
      <AppProvider>
        <Probe />
      </AppProvider>
    );
  });
  return { el, root };
}
beforeEach(() => {
  document.body.innerHTML = '';
  sessionStorage.clear();
  probe = null;
});

describe('transfer approval wiring', () => {
  it('approve moves stock, recalculates, audits once; duplicate approve is blocked with toast', async () => {
    const { root } = mountProbe();
    expect(record(probe.supply.inventory, 'FAC-A', 'MED-X').stock).toBe(5);
    await act(async () => probe.supply.decideProposal('TRF-004', 'approve'));
    expect(record(probe.supply.inventory, 'FAC-A', 'MED-X').stock).toBe(26);
    expect(record(probe.supply.inventory, 'FAC-B', 'MED-X').stock).toBe(79);
    expect(probe.supply.kpis.criticalCount).toBe(14);
    expect(probe.supply.proposals.find((p) => p.id === 'TRF-004').status).toBe('APPROVED');
    expect(probe.supply.proposals.filter((p) => p.status === 'PENDING')).toHaveLength(22);
    expect(probe.ui.auditLogs).toHaveLength(59);
    const toastCount = probe.ui.toasts.length;
    await act(async () => probe.supply.decideProposal('TRF-004', 'approve'));
    expect(record(probe.supply.inventory, 'FAC-A', 'MED-X').stock).toBe(26);
    expect(probe.ui.auditLogs).toHaveLength(59);
    expect(probe.ui.toasts.length).toBe(toastCount + 1);
    expect(probe.ui.toasts.at(-1).title).toContain('already decided');
    act(() => root.unmount());
  });

  it('deny moves no stock and does not re-offer the denied proposal', async () => {
    const { root } = mountProbe();
    await act(async () => probe.supply.decideProposal('TRF-004', 'deny'));
    expect(record(probe.supply.inventory, 'FAC-A', 'MED-X').stock).toBe(5);
    expect(probe.supply.proposals.find((p) => p.id === 'TRF-004').status).toBe('DENIED');
    expect(
      probe.supply.proposals.some(
        (p) =>
          p.status === 'PENDING' &&
          p.medicineId === 'MED-X' &&
          p.fromFacilityId === 'FAC-B' &&
          p.toFacilityId === 'FAC-A' &&
          p.qty === 21
      )
    ).toBe(false);
    act(() => root.unmount());
  });
});

describe('scenario simulation', () => {
  const scenarios = [
    ['demand increase', { demandChangePct: 50 }],
    ['demand decrease', { demandChangePct: -30 }],
    ['shipment delay', { shipmentDelayDays: 7 }],
    ['expiry wave', { expiryAdvanceDays: 20 }],
    ['facility stockout', { stockoutFacilityId: 'FAC-A' }],
    ['emergency procurement', { emergencyProcurementUnits: 50 }],
    ['redistribution impact', { applyRedistribution: true }]
  ];
  for (const [name, options] of scenarios) {
    it(`${name} never mutates the original dataset`, () => {
      const before = JSON.stringify(STOCK);
      const result = runScenario(STOCK, options);
      expect(JSON.stringify(STOCK)).toBe(before);
      expect(result.baseline.critical).toBe(15);
      expect(result.simulatedStock).not.toBe(STOCK);
    });
  }

  it('demand increase raises predicted stockouts; decrease lowers critical count', () => {
    expect(
      runScenario(STOCK, { demandChangePct: 50 }).simulated.predictedStockouts
    ).toBeGreaterThan(31);
    expect(runScenario(STOCK, { demandChangePct: -30 }).simulated.critical).toBeLessThan(15);
  });

  it('shipment delay raises procurement cost; expiry wave raises wastage', () => {
    expect(runScenario(STOCK, { shipmentDelayDays: 7 }).simulated.procurementCost).toBeGreaterThan(
      411075
    );
    const expiry = runScenario(STOCK, { expiryAdvanceDays: 20 });
    expect(expiry.simulated.expiringBatches).toBeGreaterThan(26);
    expect(expiry.simulated.wastageValue).toBeGreaterThan(20183);
  });

  it('facility stockout zeroes only the clone; emergency procurement reduces criticals', () => {
    const stockout = runScenario(STOCK, { stockoutFacilityId: 'FAC-A' });
    expect(stockout.simulated.critical).toBeGreaterThan(15);
    expect(
      stockout.simulatedStock.filter((r) => r.facilityId === 'FAC-A').every((r) => r.stock === 0)
    ).toBe(true);
    expect(runScenario(STOCK, { emergencyProcurementUnits: 100 }).simulated.critical).toBe(0);
  });

  it('redistribution impact applies pending transfers in the clone only', () => {
    const result = runScenario(STOCK, { applyRedistribution: true });
    expect(result.appliedTransfers).toHaveLength(23);
    expect(result.failedTransfers).toEqual([]);
    expect(result.simulated.critical).toBeLessThan(15);
    expect(record(STOCK, 'FAC-A', 'MED-X').stock).toBe(5);
  });
});

describe('simulation and network pages', () => {
  it('simulation page renders controls and baseline vs simulated table', () => {
    const html = renderToString(
      <AppProvider>
        <Simulation />
      </AppProvider>
    );
    expect(html).toContain('What-If Scenario Simulation');
    expect(html).toContain('Demand change');
    expect(html).toContain('Baseline');
    expect(html).toContain('Simulated');
    expect(html).toContain('never mutated');
  });

  it('network page renders SVG, keyboard facility buttons, detail and mobile fallback', () => {
    const html = renderToString(
      <AppProvider>
        <Network />
      </AppProvider>
    );
    expect(html).toContain('Supply Network Visualization');
    expect(html).toContain('Select a facility');
    expect(html).toContain('aria-pressed');
    expect(html).toContain('Mobile network fallback list');
    expect(html).toContain('pending transfer routes');
  });

  it('network facility selection updates the detail panel via button click', async () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    act(() => {
      root.render(
        <AppProvider>
          <Network />
        </AppProvider>
      );
    });
    // Accessible name is the visible text with an sr-only "Select" prefix
    // (no aria-label — WCAG 2.5.3 label-in-name, verified by e2e/a11y).
    const button = [...el.querySelectorAll('button')].find((b) =>
      b.textContent.replace(/\s+/g, ' ').trim().startsWith('Select Facility B')
    );
    expect(button).toBeTruthy();
    button.focus();
    expect(document.activeElement).toBe(button);
    await act(async () => button.click());
    expect(el.textContent).toContain('Community Health Centre, Kadur');
    expect(button.getAttribute('aria-pressed')).toBe('true');
    act(() => root.unmount());
  });
});

describe('production backend contracts (design only, not wired into demo)', () => {
  const validEnv = {
    DATABASE_URL: 'postgres://db.example.com:5432/medistock',
    AUTH_ISSUER: 'https://auth.example.com/',
    AUTH_AUDIENCE: 'medistock-api',
    SESSION_SECRET: 'x'.repeat(40)
  };
  it('validates production env and never returns the secret', () => {
    const result = validateProductionEnv(validEnv);
    expect(result.ok).toBe(true);
    expect(JSON.stringify(result)).not.toContain(validEnv.SESSION_SECRET);
    expect(result.value.port).toBe(8080);
  });
  it('rejects missing, weak and malformed env values', () => {
    expect(validateProductionEnv({}).ok).toBe(false);
    expect(validateProductionEnv({ ...validEnv, SESSION_SECRET: 'short' }).ok).toBe(false);
    expect(validateProductionEnv({ ...validEnv, DATABASE_URL: 'mysql://x' }).ok).toBe(false);
    expect(validateProductionEnv({ ...validEnv, AUTH_ISSUER: 'http://auth.example.com' }).ok).toBe(
      false
    );
    expect(validateProductionEnv({ ...validEnv, PORT: '99999' }).ok).toBe(false);
    expect(validateProductionEnv(null).ok).toBe(false);
  });
  it('permission matrix grants pharmacist approval but not viewer/auditor', () => {
    expect(hasPermission('pharmacist', 'transfer:approve')).toBe(true);
    expect(hasPermission('viewer', 'transfer:approve')).toBe(false);
    expect(hasPermission('auditor', 'transfer:approve')).toBe(false);
    expect(hasPermission('auditor', 'audit:read')).toBe(true);
    expect(hasPermission('unknown', 'inventory:read')).toBe(false);
    expect(Object.keys(PERMISSIONS)).toContain('admin');
  });
});
