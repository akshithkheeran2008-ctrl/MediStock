import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analyseAll } from '../src/services/index.js';
import { answerQuestion } from '../src/services/chatbot.js';
import { compareFacilities, transferImpact } from '../src/services/compare.js';
import { forecastDemand } from '../src/services/forecast.js';
import { projectedImpact } from '../src/services/impact.js';
import { planProcurement } from '../src/services/procurement.js';
import { runScenario } from '../src/services/simulation.js';
import {
  cloneInventory,
  executeTransfer,
  executeTransfers,
  validateTransfer
} from '../src/services/transactions.js';
import { validateInventoryDataset, validateSafeIdentifier } from '../src/security/validators.js';
import { validateProductionEnv } from '../src/backend/contracts.js';
import { shareText, proposalShareText } from '../src/utils/share.js';
import { stripHtmlTags } from '../src/utils/sanitize.js';
import { FACILITIES, MEDICINES, STOCK } from '../src/data/inventory.js';
import { AppProvider, useApp, useSupply, useUi } from '../src/context/AppContext.jsx';
import CommandPalette from '../src/components/CommandPalette.jsx';
import ErrorBoundary from '../src/components/ErrorBoundary.jsx';
import Header from '../src/components/Header.jsx';
import MoreSheet from '../src/components/MoreSheet.jsx';
import ToastContainer from '../src/components/ToastContainer.jsx';
import { useInstallPrompt } from '../src/hooks/useInstallPrompt.js';
import { useNearestFacilities } from '../src/hooks/useNearestFacilities.js';
import AuditTrail from '../src/pages/AuditTrail.jsx';
import HowItWorks from '../src/pages/HowItWorks.jsx';
import Redistribution from '../src/pages/Redistribution.jsx';
import Simulation from '../src/pages/Simulation.jsx';

/**
 * Coverage + problem-alignment suite. Targets the branches the earlier
 * suites never reached (chatbot intents, malformed datasets, transaction
 * post-conditions, palette/sheet/header/audit interactions, install and
 * geolocation hooks) and traces each of the 5 problem-statement
 * requirements to its screen and to an accuracy/edge-case assertion.
 * All data is the shipped simulated dataset or small crafted fixtures.
 */

function chatData() {
  return { ...analyseAll(STOCK), facilities: FACILITIES, medicines: MEDICINES };
}

describe('chatbot intents not covered by the suggestion chips', () => {
  it('greets, helps, and summarises today from engine KPIs', () => {
    const data = chatData();
    expect(answerQuestion('', data)).toContain('15 critical stockouts');
    expect(answerQuestion('hello', data)).toContain('23 pending transfers');
    expect(answerQuestion('help', data)).toContain('Why TRF-004?');
    const summary = answerQuestion('give me an overview', data);
    expect(summary).toContain('81 stock lines');
    expect(summary).toContain('15 critical');
  });

  it('explains the forecast model and a single medicine forecast', () => {
    const data = chatData();
    const model = answerQuestion('how does the forecast model work?', data);
    expect(model).toContain('Holt linear-trend');
    expect(model).toContain('across 81 lines');
    const med = answerQuestion('Medicine X forecast', data);
    expect(med).toContain('Medicine X forecast');
    expect(med).toContain('units/day');
    expect(med).toContain('holdout MAE');
  });

  it('handles unknown transfer ids, late proposals, and unstocked medicines', () => {
    const data = chatData();
    expect(answerQuestion('Why TRF-999?', data)).toContain('No proposal TRF-999 exists');
    const late = {
      ...data,
      proposals: data.proposals.map((p) =>
        p.id === 'TRF-004' ? { ...p, feasibility: 'LATE', arrivalMarginHours: -5 } : p
      )
    };
    expect(answerQuestion('Why TRF-004?', late)).toContain('arrives 5 h after stockout');
    const unstocked = {
      ...data,
      medicines: [...MEDICINES, { id: 'MED-NONE', name: 'Ghost Medicine' }]
    };
    expect(answerQuestion('Ghost Medicine status', unstocked)).toContain('not stocked anywhere');
  });

  it('reports a facility with no stock lines without crashing', () => {
    const data = chatData();
    const withEmpty = {
      ...data,
      facilities: [...FACILITIES, { id: 'FAC-Z', name: 'Facility Z', shortName: 'Zed' }]
    };
    const answer = answerQuestion('Facility Z', withEmpty);
    expect(answer).toContain('0 stock lines');
    expect(answer).toContain('Worst is none');
  });
});

describe('validators reject malformed datasets structurally', () => {
  it('rejects non-string identifiers', () => {
    expect(validateSafeIdentifier(42, 'Facility id')).toEqual({
      ok: false,
      error: 'Facility id must be a string identifier.'
    });
  });

  it('collects issues for non-array facilities/medicines and non-object records', () => {
    const issues = validateInventoryDataset([null], 'nope', null);
    const messages = issues.map((i) => i.issue);
    expect(messages).toContain('Facilities data is not an array.');
    expect(messages).toContain('Medicines data is not an array.');
    expect(messages).toContain('Stock record is not an object.');
  });

  it('flags missing text fields, bad batches, over-long history, and pollution keys', () => {
    const stock = [
      {
        facilityId: 'FAC-Z',
        medicineId: 'MED-Z',
        stock: 10,
        history: Array(400).fill(1),
        batches: 'not-an-array'
      },
      {
        facilityId: 'FAC-Z',
        medicineId: 'MED-Y',
        stock: 5,
        history: [1, 2, 3],
        batches: [null]
      }
    ];
    const issues = validateInventoryDataset(
      stock,
      [null, { id: 'FAC-Z' }],
      [null, { id: 'MED-Z' }]
    );
    const messages = issues.map((i) => i.issue);
    expect(messages).toContain('Facility record is not an object.');
    expect(messages).toContain('Medicine record is not an object.');
    expect(messages).toContain('Facility code is missing.');
    expect(messages).toContain('Medicine name is missing.');
    expect(messages).toContain('Consumption history is longer than the supported bound.');
    expect(messages).toContain('Batch list is missing.');
    expect(messages).toContain('Batch record is not an object.');

    const polluted = JSON.parse('[{"__proto__":{"polluted":true}}]');
    const pollutionIssues = validateInventoryDataset(polluted, FACILITIES, MEDICINES);
    expect(pollutionIssues.map((i) => i.issue)).toContain(
      'Inventory payload contains an unsafe object key or cycle.'
    );
    expect({}.polluted).toBeUndefined();
  });

  it('rejects unparseable production env URLs without echoing values', () => {
    const result = validateProductionEnv({
      DATABASE_URL: 'not a url',
      AUTH_ISSUER: 'also not a url',
      AUTH_AUDIENCE: 'medistock',
      SESSION_SECRET: 'x'.repeat(40)
    });
    expect(result).toEqual({
      ok: false,
      error: 'DATABASE_URL and AUTH_ISSUER must be valid URLs.'
    });
  });
});

function stockRecord(facilityId, stock, batches) {
  return { facilityId, medicineId: 'MED-X', stock, history: [1], batches };
}
function proposal(overrides = {}) {
  return {
    id: 'TRF-T01',
    status: 'PENDING',
    qty: 10,
    medicineId: 'MED-X',
    medicineName: 'Medicine X',
    fromFacilityId: 'FAC-B',
    fromFacilityName: 'Facility B',
    toFacilityId: 'FAC-A',
    toFacilityName: 'Facility A',
    ...overrides
  };
}

describe('transaction engine failure post-conditions', () => {
  const donor = () => stockRecord('FAC-B', 100, [{ batchId: 'BX-1', qty: 100, expiryDays: 20 }]);
  const receiver = () => stockRecord('FAC-A', 5, [{ batchId: 'AX-1', qty: 5, expiryDays: 60 }]);

  it('clones via the JSON fallback when structuredClone is unavailable', () => {
    const original = globalThis.structuredClone;
    globalThis.structuredClone = undefined;
    try {
      const copy = cloneInventory([{ a: [1, 2] }]);
      expect(copy).toEqual([{ a: [1, 2] }]);
    } finally {
      globalThis.structuredClone = original;
    }
  });

  it('rejects id-less, same-facility, invalid-batch and batch-short proposals', () => {
    const stock = [donor(), receiver()];
    expect(validateTransfer(stock, proposal({ id: '' })).code).toBe('INVALID_PROPOSAL');
    expect(validateTransfer(stock, proposal({ toFacilityId: 'FAC-B' })).code).toBe('SAME_FACILITY');
    const badBatch = [
      stockRecord('FAC-B', 100, [{ batchId: 'BX-1', qty: -1, expiryDays: 20 }]),
      receiver()
    ];
    expect(validateTransfer(badBatch, proposal()).code).toBe('INVALID_BATCH');
    const batchShort = [
      stockRecord('FAC-B', 100, [{ batchId: 'BX-1', qty: 4, expiryDays: 20 }]),
      receiver()
    ];
    expect(validateTransfer(batchShort, proposal()).code).toBe('INSUFFICIENT_BATCH_STOCK');
  });

  it('de-duplicates receiver batch ids with a numeric suffix', () => {
    const stock = [
      donor(),
      stockRecord('FAC-A', 15, [
        { batchId: 'BX-1-TX-TRF-T01', qty: 10, expiryDays: 30 },
        { batchId: 'AX-1', qty: 5, expiryDays: 60 }
      ])
    ];
    const result = executeTransfer({ stock, proposal: proposal() });
    expect(result.ok).toBe(true);
    expect(result.allocations[0].receiverBatchId).toBe('BX-1-TX-TRF-T01-2');
    const ids = result.stock.flatMap((r) => r.batches.map((b) => b.batchId));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('blocks execution when batch totals or non-negative post-conditions fail', () => {
    const mismatch = [
      stockRecord('FAC-B', 100, [{ batchId: 'BX-1', qty: 50, expiryDays: 20 }]),
      receiver()
    ];
    const mismatchResult = executeTransfer({ stock: mismatch, proposal: proposal() });
    expect(mismatchResult.ok).toBe(false);
    expect(mismatchResult.code).toBe('BATCH_TOTAL_MISMATCH');
    expect(mismatchResult.stock).toBe(mismatch);

    const negative = [donor(), stockRecord('FAC-A', -20, [])];
    const negativeResult = executeTransfer({ stock: negative, proposal: proposal() });
    expect(negativeResult.ok).toBe(false);
    expect(negativeResult.code).toBe('NEGATIVE_INVENTORY');
    expect(negativeResult.stock).toBe(negative);
  });

  it('collects failures in a batch queue without stopping later transfers', () => {
    const result = executeTransfers([donor(), receiver()], [null, proposal()]);
    expect(result.applied).toEqual(['TRF-T01']);
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0].id).toBe('unknown');
  });
});

describe('compare / impact / simulation edge cases', () => {
  it('treats a missing facility side as worse, and two missing sides as a tie', () => {
    const { stockouts, expiry, proposals } = analyseAll();
    const data = { stockouts, expiry, proposals };
    const oneMissing = compareFacilities(data, 'FAC-A', 'FAC-Z');
    expect(oneMissing.rows.every((r) => r.worse === 'B')).toBe(true);
    const otherMissing = compareFacilities(data, 'FAC-Z', 'FAC-A');
    expect(otherMissing.rows.every((r) => r.worse === 'A')).toBe(true);
    const bothMissing = compareFacilities(data, 'FAC-Z', 'FAC-Y');
    expect(bothMissing.rows.every((r) => r.worse === 'tie')).toBe(true);
  });

  it('transfer impact is null-sided when a facility does not stock the medicine', () => {
    const { stockouts, proposals } = analyseAll();
    const trf = proposals.find((p) => p.id === 'TRF-004');
    const impact = transferImpact({ stockouts }, { ...trf, toFacilityId: 'FAC-Z' });
    expect(impact.destination).toBeNull();
    expect(impact.source.facilityName).toBe('Facility B');
  });

  it('projected impact counts late transfers and ignores decided ones', () => {
    const analysis = analyseAll();
    const late = analysis.proposals.map((p, i) =>
      i === 0 ? { ...p, feasibility: 'LATE', arrivesBeforeStockout: false } : p
    );
    const impact = projectedImpact({ ...analysis, proposals: late });
    expect(impact.transfers).toBe(23);
    expect(impact.lateTransfers).toBe(1);
    expect(impact.feasibleTransfers).toBe(22);
    const decided = projectedImpact({
      ...analysis,
      proposals: analysis.proposals.map((p) => ({ ...p, status: 'DENIED' }))
    });
    expect(decided.transfers).toBe(0);
    expect(decided.daysCoverGained).toBe(0);
  });

  it('simulation clamps hostile option values instead of exploding', () => {
    const result = runScenario(STOCK, {
      demandChangePct: Number.NaN,
      shipmentDelayDays: 9999,
      expiryAdvanceDays: -5,
      emergencyProcurementUnits: -10
    });
    expect(result.leadTimeDeltaDays).toBe(60);
    expect(result.simulated.critical).toBeGreaterThanOrEqual(0);
    expect(runScenario(null).baseline.critical).toBe(0);
  });
});

describe('forecast and procurement accuracy edges (requirements 1 and 4)', () => {
  it('forecasts a declining trend, never below zero, and filters bad samples', () => {
    const declining = Array.from({ length: 30 }, (_, i) => 30 - i);
    const f = forecastDemand(declining);
    expect(f.trendPerDay).toBeLessThan(0);
    expect(f.forecastDaily).toBeGreaterThanOrEqual(0);
    const steep = forecastDemand(Array.from({ length: 30 }, (_, i) => Math.max(0, 60 - i * 4)));
    expect(steep.forecastDaily).toBeGreaterThanOrEqual(0);
    const dirty = forecastDemand([5, Number.NaN, -2, 'x', 5, 5, 5, 5, 5, 5, 5]);
    expect(Number.isFinite(dirty.forecastDaily)).toBe(true);
    // Shortest history with a real 7-day holdout split still scores finite MAE.
    const minimal = forecastDemand([2, 3, 4, 5, 6, 7, 8, 9]);
    expect(Number.isFinite(minimal.holdoutMae)).toBe(true);
    expect(Number.isFinite(minimal.naiveMae)).toBe(true);
  });

  it('procurement formula, late flag, and skips unknown or well-stocked rows', () => {
    const row = (overrides = {}) => ({
      facilityId: 'FAC-A',
      medicineId: 'MED-X', // lead time 7 days, unit cost 12
      avgDaily: 2,
      stock: 5,
      days: 2.5,
      stockoutDate: '2026-12-09',
      band: 'CRITICAL',
      safetyStock: 3,
      reorderPoint: 17,
      belowReorderPoint: true,
      forecastDaily: 2,
      forecastTrendPerDay: 0,
      forecastHoldoutMae: 0.1,
      forecastNaiveMae: 0.2,
      ...overrides
    });
    const rows = planProcurement(
      [],
      [
        row(),
        row({ facilityId: 'FAC-Z' }),
        row({ medicineId: 'MED-ZZZ' }),
        row({ stock: 1000, days: 500, stockoutDate: '2028-01-01' })
      ]
    );
    expect(rows).toHaveLength(1);
    // ceil((7 lead + 14 buffer) * 2/day - 5 stock) = 37
    expect(rows[0].qty).toBe(37);
    expect(rows[0].totalCost).toBe(37 * 12);
    expect(rows[0].arrivesAfterStockout).toBe(true);
    expect(rows[0].stockoutGapDays).toBe(4.5);
    // A lead-time reduction larger than the lead time clamps at zero lead.
    const rushed = planProcurement([], [row()], -30);
    expect(rushed[0].leadTimeDays).toBe(0);
    expect(rushed[0].qty).toBe(23);
    // Non-finite scenario delta is treated as no delta.
    expect(planProcurement([], [row()], Number.NaN)[0].qty).toBe(37);
    expect(planProcurement([], null)).toEqual([]);
  });
});

describe('share and sanitize fallbacks', () => {
  afterEach(() => {
    delete navigator.share;
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
  });

  it('reports a cancelled share sheet distinctly from a copy', async () => {
    const abort = new Error('cancelled');
    abort.name = 'AbortError';
    Object.defineProperty(navigator, 'share', {
      value: async () => {
        throw abort;
      },
      configurable: true
    });
    await expect(shareText({ title: 'T', text: 'x' })).resolves.toBe('cancelled');
  });

  it('builds the one-line proposal share text from engine fields', () => {
    const trf = analyseAll().proposals.find((p) => p.id === 'TRF-004');
    const text = proposalShareText(trf, '≈ 56 min by road', '28 Dec 2026');
    expect(text).toContain('TRF-004: 21 units of Medicine X');
    expect(text).toContain('Batch BX-101, expires 28 Dec 2026');
  });

  it('truncates unclosed script/style blocks instead of leaking them', () => {
    expect(stripHtmlTags('safe<script>alert(1)')).toBe('safe');
    expect(stripHtmlTags('safe<script>alert(1)</script')).toBe('safe');
    expect(stripHtmlTags('a<style>.x{}</style>b')).toBe('ab');
  });
});

// ---------------------------------------------------------------------------
// UI / hooks interactions
// ---------------------------------------------------------------------------

async function mount(tree) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => {
    root.render(tree);
  });
  return { el, root };
}

function buttonContaining(el, text) {
  return [...el.querySelectorAll('button')].find((b) => b.textContent.includes(text));
}

async function click(el) {
  await act(async () => {
    el.click();
  });
}

async function setInputValue(input, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
}

describe('command palette, header, and ledger quick actions', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    sessionStorage.clear();
    window.location.hash = '';
  });

  it('filters modules/medicines, navigates, and runs verify/tamper actions', async () => {
    let ui;
    function Probe() {
      ui = useUi();
      return null;
    }
    const { el, root } = await mount(
      <AppProvider>
        <Probe />
        <Header />
        <CommandPalette />
        <ToastContainer />
      </AppProvider>
    );

    // Header search button opens the palette; content click does not close
    // it, overlay click does.
    await click(el.querySelector('button[aria-label="Search"]'));
    expect(el.querySelector('[role="dialog"]')).toBeTruthy();
    await click(el.querySelector('[role="dialog"]'));
    expect(el.querySelector('[role="dialog"]')).toBeTruthy();
    await click(el.querySelector('[role="dialog"]').parentElement);
    expect(el.querySelector('[role="dialog"]')).toBeNull();

    // Typing filters the module list; selecting navigates and closes.
    await act(async () => ui.setCommandPaletteOpen(true));
    await setInputValue(el.querySelector('input[aria-label^="Search modules"]'), 'expiry');
    expect(buttonContaining(el, 'Expiry Intelligence')).toBeTruthy();
    expect(buttonContaining(el, 'Command Center')).toBeUndefined();
    await click(buttonContaining(el, 'Expiry Intelligence'));
    expect(ui.page).toBe('expiry');
    expect(el.querySelector('[role="dialog"]')).toBeNull();

    // Medicine search jumps to Stockout Intelligence.
    await act(async () => ui.setCommandPaletteOpen(true));
    await setInputValue(el.querySelector('input[aria-label^="Search modules"]'), 'Medicine X');
    await click(buttonContaining(el, 'Medicine X'));
    expect(ui.page).toBe('stockouts');

    // Quick actions: verify intact ledger, then tamper, then verify broken.
    await act(async () => ui.setCommandPaletteOpen(true));
    await click(buttonContaining(el, 'Verify Ledger Integrity'));
    expect(ui.page).toBe('audit');
    expect(el.textContent).toContain('Ledger Verified');

    await act(async () => ui.setCommandPaletteOpen(true));
    await click(buttonContaining(el, 'Simulate Tamper'));
    expect(el.textContent).toContain('Tamper Simulated');
    expect(ui.auditLogs[2].action).toContain('[TAMPERED]');

    await act(async () => ui.setCommandPaletteOpen(true));
    await click(buttonContaining(el, 'Verify Ledger Integrity'));
    expect(el.textContent).toContain('Ledger Broken');

    await act(async () => ui.setCommandPaletteOpen(true));
    await click(buttonContaining(el, 'Open Audit Trail'));
    expect(ui.page).toBe('audit');
    act(() => root.unmount());
  });

  it('header alerts dropdown opens, Escape closes, and a row navigates', async () => {
    let ui;
    function Probe() {
      ui = useUi();
      return null;
    }
    const { el, root } = await mount(
      <AppProvider>
        <Probe />
        <Header />
      </AppProvider>
    );
    const bell = el.querySelector('button[aria-label^="Critical stockout alerts"]');
    await click(bell);
    expect(bell.getAttribute('aria-expanded')).toBe('true');
    expect(el.textContent).toContain('15 live');
    await act(async () => {
      bell.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(bell.getAttribute('aria-expanded')).toBe('false');
    await click(bell);
    const row = [...el.querySelectorAll('button')].find((b) => b.textContent.includes('days left'));
    await click(row);
    expect(ui.page).toBe('stockouts');
    expect(bell.getAttribute('aria-expanded')).toBe('false');
    act(() => root.unmount());
  });
});

describe('more sheet navigation and install rows', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    sessionStorage.clear();
    window.location.hash = '';
  });

  it('every sheet row navigates to its page and closes the sheet', async () => {
    let ui;
    function Probe() {
      ui = useUi();
      return null;
    }
    const onClose = vi.fn();
    const { el, root } = await mount(
      <AppProvider>
        <Probe />
        <MoreSheet open onClose={onClose} />
      </AppProvider>
    );
    const cases = [
      ['AI Decision Intelligence', 'decisions'],
      ['Compare', 'compare'],
      ['Scenario Simulation', 'simulation'],
      ['Supply Network', 'network'],
      ['Audit Trail', 'audit'],
      ['How This Solves the Problem', 'how']
    ];
    for (const [label, page] of cases) {
      await click(buttonContaining(el, label));
      expect(ui.page).toBe(page);
    }
    expect(onClose).toHaveBeenCalledTimes(cases.length);
    act(() => root.unmount());
  });

  it('install row prompts when the browser offered installation', async () => {
    const onClose = vi.fn();
    const prompt = vi.fn(async () => {});
    const { el, root } = await mount(
      <AppProvider>
        <MoreSheet open onClose={onClose} />
      </AppProvider>
    );
    const event = new Event('beforeinstallprompt');
    event.prompt = prompt;
    event.userChoice = Promise.resolve({ outcome: 'accepted' });
    await act(async () => {
      window.dispatchEvent(event);
    });
    await click(buttonContaining(el, 'Install MediStock App'));
    expect(prompt).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
    act(() => root.unmount());
  });

  it('install row toggles iOS instructions on iPhone', async () => {
    const originalUa = navigator.userAgent;
    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
      configurable: true
    });
    try {
      const { el, root } = await mount(
        <AppProvider>
          <MoreSheet open onClose={() => {}} />
        </AppProvider>
      );
      await click(buttonContaining(el, 'Install on iPhone'));
      expect(el.textContent).toContain('Add to Home Screen');
      act(() => root.unmount());
    } finally {
      Object.defineProperty(navigator, 'userAgent', { value: originalUa, configurable: true });
    }
  });
});

describe('install prompt and nearest-facility hooks', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    sessionStorage.clear();
  });
  afterEach(() => {
    delete navigator.geolocation;
    vi.restoreAllMocks();
  });

  it('promptInstall resolves false without a prompt, true on accept, false on error', async () => {
    let state;
    function Probe() {
      state = useInstallPrompt();
      return null;
    }
    const { root } = await mount(<Probe />);
    await expect(state.promptInstall()).resolves.toBe(false);

    const accepted = new Event('beforeinstallprompt');
    accepted.prompt = vi.fn();
    accepted.userChoice = Promise.resolve({ outcome: 'accepted' });
    await act(async () => window.dispatchEvent(accepted));
    expect(state.canInstall).toBe(true);
    let outcome;
    await act(async () => {
      outcome = await state.promptInstall();
    });
    expect(outcome).toBe(true);
    expect(state.canInstall).toBe(false);

    const broken = new Event('beforeinstallprompt');
    broken.prompt = () => {
      throw new Error('no prompt');
    };
    broken.userChoice = Promise.resolve({ outcome: 'dismissed' });
    await act(async () => window.dispatchEvent(broken));
    await act(async () => {
      outcome = await state.promptInstall();
    });
    expect(outcome).toBe(false);

    await act(async () => state.dismissInstall());
    expect(sessionStorage.getItem('medistock-install-dismissed')).toBe('1');
    act(() => root.unmount());
  });

  it('detects standalone display mode', async () => {
    const original = window.matchMedia;
    window.matchMedia = vi.fn(() => ({ matches: true }));
    try {
      let state;
      function Probe() {
        state = useInstallPrompt();
        return null;
      }
      const { root } = await mount(<Probe />);
      expect(state.isStandalone).toBe(true);
      expect(state.showInstallCard).toBe(false);
      act(() => root.unmount());
    } finally {
      window.matchMedia = original;
    }
  });

  it('locates nearest facilities, and degrades on denial or missing geolocation', async () => {
    let state;
    function Probe() {
      state = useNearestFacilities(FACILITIES);
      return null;
    }
    const { root } = await mount(<Probe />);

    Object.defineProperty(navigator, 'geolocation', {
      value: {
        getCurrentPosition: (ok) =>
          ok({ coords: { latitude: FACILITIES[0].lat, longitude: FACILITIES[0].lng } })
      },
      configurable: true
    });
    await act(async () => state.locate());
    expect(state.status).toBe('ready');
    expect(state.sorted[0].id).toBe('FAC-A');
    expect(state.sorted[0].distanceKm).toBe(0);
    const distances = state.sorted.map((f) => f.distanceKm);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));

    Object.defineProperty(navigator, 'geolocation', {
      value: { getCurrentPosition: (_ok, err) => err(new Error('denied')) },
      configurable: true
    });
    await act(async () => state.locate());
    expect(state.status).toBe('unavailable');
    expect(state.error).toContain('permission denied');

    delete navigator.geolocation;
    await act(async () => state.locate());
    expect(state.status).toBe('unavailable');
    expect(state.error).toContain('not available on this device');
    act(() => root.unmount());
  });
});

describe('error boundary and context guards', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    window.location.hash = '';
  });

  it('catches a render error, reports it, and resets to the dashboard', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onError = vi.fn();
    let shouldThrow = true;
    function Boom() {
      if (shouldThrow) throw new Error('boom');
      return <p>recovered</p>;
    }
    const { el, root } = await mount(
      <ErrorBoundary onError={onError}>
        <Boom />
      </ErrorBoundary>
    );
    expect(el.textContent).toContain('Module Telemetry Recovered');
    expect(onError).toHaveBeenCalled();
    shouldThrow = false;
    await click(buttonContaining(el, 'Re-initialize Command Module'));
    expect(el.textContent).toContain('recovered');
    expect(window.location.hash).toBe('#/dashboard');
    consoleSpy.mockRestore();
    act(() => root.unmount());
  });

  it('useUi/useSupply throw outside a provider; useApp composes both inside', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    function UiProbe() {
      useUi();
      return null;
    }
    function SupplyProbe() {
      useSupply();
      return null;
    }
    const el1 = document.createElement('div');
    document.body.appendChild(el1);
    expect(() => act(() => createRoot(el1).render(<UiProbe />))).toThrow(
      'useUi must be used within an AppProvider'
    );
    const el2 = document.createElement('div');
    document.body.appendChild(el2);
    expect(() => act(() => createRoot(el2).render(<SupplyProbe />))).toThrow(
      'useSupply must be used within an AppProvider'
    );
    consoleSpy.mockRestore();

    let app;
    function AppProbe() {
      app = useApp();
      return null;
    }
    const { root } = await mount(
      <AppProvider>
        <AppProbe />
      </AppProvider>
    );
    expect(app.page).toBeTruthy();
    expect(app.proposals).toHaveLength(23);
    act(() => root.unmount());
  });
});

describe('audit trail verify, filter, and CSV export', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    sessionStorage.clear();
    window.location.hash = '';
  });
  afterEach(() => vi.restoreAllMocks());

  it('verifies the chain, filters by actor type, and downloads a CSV', async () => {
    const blobs = [];
    URL.createObjectURL = vi.fn((blob) => {
      blobs.push(blob);
      return 'blob:mock';
    });
    URL.revokeObjectURL = vi.fn();
    const anchorClick = vi
      .spyOn(window.HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function () {
        this.dataset.clicked = '1';
      });

    const { el, root } = await mount(
      <AppProvider>
        <AuditTrail />
        <ToastContainer />
      </AppProvider>
    );
    await click(buttonContaining(el, 'Verify Chain'));
    expect(el.textContent).toContain('Chain intact — all 58 entries');

    const humanFilter = [...el.querySelectorAll('button')].find(
      (b) => b.textContent.trim() === 'human'
    );
    await click(humanFilter);
    expect(el.textContent).toContain('Showing 0 of 0');

    await click(buttonContaining(el, 'Export Audit CSV'));
    expect(anchorClick).toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock');
    const csv = await blobs[0].text();
    expect(csv.startsWith('id,timestamp,actor,action,target,type,hash')).toBe(true);
    expect(csv).toContain('"MS-0001"');
    expect(csv.trim().split('\n')).toHaveLength(59);
    expect(el.textContent).toContain('CSV Exported');
    act(() => root.unmount());
  });
});

describe('redistribution share outcomes', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    sessionStorage.clear();
    window.location.hash = '';
  });
  afterEach(() => {
    delete navigator.share;
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
  });

  it('toasts shared, copied, and unavailable outcomes for TRF-004', async () => {
    const { el, root } = await mount(
      <AppProvider>
        <Redistribution />
        <ToastContainer />
      </AppProvider>
    );
    const shareButton = () =>
      el.querySelector('button[aria-label="Share transfer proposal TRF-004"]');
    expect(shareButton()).toBeTruthy();

    const shared = [];
    Object.defineProperty(navigator, 'share', {
      value: async (data) => shared.push(data),
      configurable: true
    });
    await click(shareButton());
    expect(shared[0].text).toContain('21 units of Medicine X');
    expect(el.textContent).toContain('Proposal shared');

    delete navigator.share;
    const copied = [];
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text) => copied.push(text) },
      configurable: true
    });
    await click(shareButton());
    expect(copied[0]).toContain('TRF-004');
    expect(el.textContent).toContain('Proposal copied');

    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    await click(shareButton());
    expect(el.textContent).toContain('Sharing unavailable');
    act(() => root.unmount());
  });
});

describe('simulation controls announce a scenario', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    sessionStorage.clear();
    window.location.hash = '';
  });

  it('demand, facility, redistribution toggle, and announce update the result', async () => {
    const { el, root } = await mount(
      <AppProvider>
        <Simulation />
        <ToastContainer />
      </AppProvider>
    );
    const demand = [...el.querySelectorAll('label')].find((l) =>
      l.textContent.includes('Demand change')
    );
    await setInputValue(demand.querySelector('input'), '50');
    const select = el.querySelector('select');
    const selectSetter = Object.getOwnPropertyDescriptor(
      window.HTMLSelectElement.prototype,
      'value'
    ).set;
    await act(async () => {
      selectSetter.call(select, 'FAC-A');
      select.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
    const toggle = el.querySelector('input[type="checkbox"]');
    await click(toggle);
    expect(toggle.checked).toBe(true);
    await click(buttonContaining(el, 'Announce simulation result'));
    expect(el.textContent).toContain('Simulation complete. Critical 15');
    expect(el.textContent).toContain('Dataset unchanged.');
    act(() => root.unmount());
  });
});

// ---------------------------------------------------------------------------
// Problem alignment trace: each of the 5 requirements -> screen + evidence.
// Requirement text mirrors src/pages/HowItWorks.jsx (the in-app mapping).
// ---------------------------------------------------------------------------

describe('problem alignment: 5 requirements map to screens with engine evidence', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    sessionStorage.clear();
    window.location.hash = '';
  });

  it('HowItWorks rows open the solving screen for each requirement', async () => {
    let ui;
    function Probe() {
      ui = useUi();
      return null;
    }
    const { el, root } = await mount(
      <AppProvider>
        <Probe />
        <HowItWorks />
      </AppProvider>
    );
    const cases = [
      ['Predict medicine shortages', 'stockouts', 'Facility A runs out of Medicine X in 4.0 days'],
      ['Identify expiry risk', 'expiry', 'FEFO'],
      ['Match surplus facilities', 'redistribution', '23 transfer proposals'],
      ['Generate procurement recommendations', 'procurement', '50 recommendations'],
      ['Explain why a shortage may occur', 'decisions', 'decision cards']
    ];
    for (const [requirement, page, evidence] of cases) {
      const row = buttonContaining(el, requirement);
      expect(row, requirement).toBeTruthy();
      expect(row.textContent).toContain(evidence);
      await click(row);
      expect(ui.page).toBe(page);
    }
    await click(buttonContaining(el, 'Back to Command Center'));
    expect(ui.page).toBe('dashboard');
    act(() => root.unmount());
  });

  it('requirement evidence recomputes from the engine, not hardcoding', () => {
    const a = analyseAll();
    // 1. Predict shortages + when: worst pair is genuinely the minimum cover.
    const worst = [...a.stockouts].sort((x, y) => x.days - y.days)[0];
    expect(a.stockouts.every((r) => r.days >= worst.days)).toBe(true);
    expect(worst.band).toBe('CRITICAL');
    // 2. Expiry risk + wastage action: at-risk qty never exceeds batch qty.
    for (const e of a.expiry) {
      expect(e.atRiskQty).toBeLessThanOrEqual(e.qty);
      expect(e.wastageValue).toBeGreaterThanOrEqual(0);
      if (e.atRiskQty === 0) expect(e.wastageValue).toBe(0);
      expect(e.action).toBeTruthy();
    }
    // 3. Surplus->shortage matching respects expiry/transport: every
    //    proposal carries distance, travel time, batch expiry, feasibility.
    for (const p of a.proposals) {
      expect(p.distanceKm).toBeGreaterThan(0);
      expect(p.transportHours).toBeGreaterThan(0);
      expect(p.sourceBatchId).toBeTruthy();
      expect(['FEASIBLE', 'LATE']).toContain(p.feasibility);
      expect(p.arrivesBeforeStockout).toBe(p.arrivalMarginHours >= 0);
    }
    // 4. Procurement from consumption/stock/lead time (formula checked above).
    for (const p of a.procurement) {
      expect(p.totalCost).toBe(p.qty * p.unitCost);
      expect(p.arrivesAfterStockout).toBe(p.arrivalDate > p.stockoutDate);
    }
    // 5. Explain why/affected/action: decision cards carry all three.
    for (const d of a.decisions) {
      expect(Array.isArray(d.why) && d.why.length > 0).toBe(true);
      expect(Array.isArray(d.affected) && d.affected.length > 0).toBe(true);
      expect(d.action).toBeTruthy();
    }
  });
});
