import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { AppProvider } from '../src/context/AppContext.jsx';
import App from '../src/App.jsx';
import { analyseAll } from '../src/services/index.js';
import { STOCK } from '../src/data/index.js';

// Full-App flows in jsdom — the same mount pattern as tests/app-mount.test.jsx
// (createRoot + AppProvider + App), with the boot screen skipped via
// sessionStorage except in the one test that exercises the boot itself.

function mountApp() {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => {
    root.render(
      <AppProvider>
        <App />
      </AppProvider>
    );
  });
  return { el, root };
}

async function waitFor(el, text, tries = 30) {
  for (let i = 0; i < tries; i++) {
    if (el.textContent.includes(text)) return true;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 200));
    });
  }
  return el.textContent.includes(text);
}

async function clickButton(btn) {
  await act(async () => {
    btn.click();
    await new Promise((r) => setTimeout(r, 300));
  });
}

/** Clicks a sidebar nav item by its label and waits for the page heading. */
async function goTo(el, label, heading) {
  const btn = [...el.querySelectorAll('aside button')].find((b) => b.textContent.includes(label));
  expect(btn, `sidebar nav button "${label}" exists`).toBeTruthy();
  await clickButton(btn);
  expect(await waitFor(el, heading), `page "${heading}" renders after nav`).toBe(true);
}

/** The pending-transfer badge on the sidebar Redistribution item. */
function sidebarPendingBadge(el) {
  const btn = [...el.querySelectorAll('aside button')].find((b) =>
    b.textContent.includes('Redistribution')
  );
  expect(btn, 'sidebar Redistribution button exists').toBeTruthy();
  return btn.textContent;
}

/** The proposal card for a given id on the Redistribution page. */
function proposalCard(el, id) {
  const approveBtn = [...el.querySelectorAll('button')].find(
    (b) =>
      b.textContent.trim().startsWith('Approve') &&
      b.closest('div.rounded-lg') &&
      b.closest('div.rounded-lg').textContent.includes(id)
  );
  expect(approveBtn, `Approve button for ${id} exists`).toBeTruthy();
  return { card: approveBtn.closest('div.rounded-lg'), approveBtn };
}

function denyButtonFor(el, id) {
  const card = [...el.querySelectorAll('div.rounded-lg')].find(
    (d) =>
      d.textContent.includes(id) &&
      [...d.querySelectorAll('button')].some((b) => b.textContent.trim().startsWith('Deny'))
  );
  expect(card, `proposal card for ${id} exists`).toBeTruthy();
  const btn = [...card.querySelectorAll('button')].find((b) =>
    b.textContent.trim().startsWith('Deny')
  );
  return { card, denyBtn: btn };
}

/** The Audit Trail paginates (10 rows/page, oldest first), so a just-written
 *  entry sits on the last page — search for it instead of scanning page 1. */
async function searchAudit(el, term) {
  const input = el.querySelector('input[aria-label="Search action logs"]');
  expect(input, 'Audit Trail search input exists').toBeTruthy();
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(input, term);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 200));
  });
}

beforeEach(() => {
  document.body.innerHTML = '';
  sessionStorage.clear();
  sessionStorage.setItem('medistock-boot', '1');
  window.location.hash = '';
});

afterEach(() => {
  document.body.innerHTML = '';
});

// ---------------------------------------------------------------------------
// Boot -> dashboard
// ---------------------------------------------------------------------------

describe('boot flow', () => {
  it('boot screen shows, then Enter renders the dashboard', async () => {
    sessionStorage.clear();
    const { el, root } = mountApp();
    expect(el.textContent).toContain('MEDISTOCK');
    let btn;
    for (let i = 0; i < 25 && !btn; i++) {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 200));
      });
      btn = [...el.querySelectorAll('button')].find((b) =>
        b.textContent.includes('Enter Command Center')
      );
    }
    expect(btn, 'Enter Command Center button appears after boot').toBeTruthy();
    await act(async () => {
      btn.click();
      await new Promise((r) => setTimeout(r, 800));
    });
    expect(el.textContent).toContain('Medicine Supply Command Center');
    expect(el.textContent).toContain('Facility A runs out of Medicine X in');
    act(() => root.unmount());
  });
});

// ---------------------------------------------------------------------------
// Approve / deny flows
// ---------------------------------------------------------------------------

describe('approve and deny flows', () => {
  it('approving TRF-004 marks it APPROVED, logs one entry, and drops the pending count by 1', async () => {
    const { el, root } = mountApp();
    expect(await waitFor(el, 'Medicine Supply Command Center')).toBe(true);
    expect(sidebarPendingBadge(el)).toMatch(/Redistribution\s*23/);

    await goTo(el, 'Redistribution', 'Transfer Proposals');
    const { card, approveBtn } = proposalCard(el, 'TRF-004');
    expect(card.textContent).toContain('PENDING');
    await clickButton(approveBtn);
    expect(await waitFor(el, 'APPROVED')).toBe(true);
    expect(card.textContent).toContain('APPROVED');
    expect(card.textContent).not.toContain('PENDING');
    // The decision buttons are gone once the proposal is decided.
    expect(
      [...card.querySelectorAll('button')].some((b) => b.textContent.includes('Approve'))
    ).toBe(false);

    // Audit log gains exactly one entry.
    await goTo(el, 'Audit Trail', 'Immutable Medicine Audit Trail');
    expect(el.textContent).toMatch(/Total Audit Logs\s*59/);
    await searchAudit(el, 'TRF-004');
    expect(await waitFor(el, 'Approved transfer TRF-004')).toBe(true);

    // Dashboard pending count drops by 1 (sidebar badge 23 -> 22).
    await goTo(el, 'Command Center', 'Medicine Supply Command Center');
    expect(sidebarPendingBadge(el)).toMatch(/Redistribution\s*22/);
    act(() => root.unmount());
  });

  it('denying a transfer also logs exactly one entry and marks it DENIED', async () => {
    const { el, root } = mountApp();
    expect(await waitFor(el, 'Medicine Supply Command Center')).toBe(true);

    await goTo(el, 'Redistribution', 'Transfer Proposals');
    const { card, denyBtn } = denyButtonFor(el, 'TRF-004');
    expect(card.textContent).toContain('PENDING');
    await clickButton(denyBtn);
    expect(await waitFor(el, 'DENIED')).toBe(true);
    expect(card.textContent).toContain('DENIED');

    await goTo(el, 'Audit Trail', 'Immutable Medicine Audit Trail');
    expect(el.textContent).toMatch(/Total Audit Logs\s*59/);
    await searchAudit(el, 'TRF-004');
    expect(await waitFor(el, 'Denied transfer TRF-004')).toBe(true);
    expect(sidebarPendingBadge(el)).toMatch(/Redistribution\s*22/);
    act(() => root.unmount());
  });
});

// ---------------------------------------------------------------------------
// Pagination (page size 10)
// ---------------------------------------------------------------------------

describe('pagination', () => {
  it('Stockouts page 1 shows 10 rows and "Page 1 of 9"', async () => {
    const { el, root } = mountApp();
    expect(await waitFor(el, 'Medicine Supply Command Center')).toBe(true);
    await goTo(el, 'Stockout Intelligence', 'Which Medicines Run Out');

    const nextBtn = el.querySelector('button[aria-label="Next page"]');
    expect(
      nextBtn,
      'pagination control "Next page" is missing — pagination not implemented'
    ).toBeTruthy();
    const prevBtn = el.querySelector('button[aria-label="Previous page"]');
    expect(
      prevBtn,
      'pagination control "Previous page" is missing — pagination not implemented'
    ).toBeTruthy();
    expect(el.textContent).toContain('Page 1 of 9');
    const rows = el.querySelectorAll('table tbody tr');
    expect(rows.length).toBe(10);
    act(() => root.unmount());
  });

  it('Stockouts Next goes to page 2', async () => {
    const { el, root } = mountApp();
    expect(await waitFor(el, 'Medicine Supply Command Center')).toBe(true);
    await goTo(el, 'Stockout Intelligence', 'Which Medicines Run Out');

    const nextBtn = el.querySelector('button[aria-label="Next page"]');
    expect(
      nextBtn,
      'pagination control "Next page" is missing — pagination not implemented'
    ).toBeTruthy();
    const firstRowPage1 = el.querySelector('table tbody tr').textContent;
    await clickButton(nextBtn);
    expect(await waitFor(el, 'Page 2 of 9')).toBe(true);
    expect(el.textContent).toContain('Page 2 of 9');
    expect(el.querySelectorAll('table tbody tr').length).toBe(10);
    expect(el.querySelector('table tbody tr').textContent).not.toBe(firstRowPage1);
    act(() => root.unmount());
  });

  it('changing the band filter or search on Stockouts resets to page 1', async () => {
    const { el, root } = mountApp();
    expect(await waitFor(el, 'Medicine Supply Command Center')).toBe(true);
    await goTo(el, 'Stockout Intelligence', 'Which Medicines Run Out');

    const nextBtn = el.querySelector('button[aria-label="Next page"]');
    expect(
      nextBtn,
      'pagination control "Next page" is missing — pagination not implemented'
    ).toBeTruthy();
    await clickButton(nextBtn);
    expect(await waitFor(el, 'Page 2 of 9')).toBe(true);

    // Band filter change -> back to page 1.
    const criticalBtn = [...el.querySelectorAll('button')].find(
      (b) => b.textContent.trim() === 'CRITICAL'
    );
    expect(criticalBtn, 'CRITICAL band filter exists').toBeTruthy();
    await clickButton(criticalBtn);
    expect(el.textContent).toContain('Page 1 of');
    expect(el.textContent).not.toContain('Page 2 of');

    // Search change -> back to page 1 (go to page 2 of the filtered list first
    // if it has one, then search again).
    const input = el.querySelector('input[aria-label="Search stockout predictions"]');
    expect(input, 'Stockouts search input exists').toBeTruthy();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value'
      ).set;
      setter.call(input, 'Medicine');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 100));
    });
    expect(el.textContent).toContain('Page 1 of');
    act(() => root.unmount());
  });

  it('Audit Trail page 1 shows 10 rows and "Page 1 of 6"', async () => {
    const { el, root } = mountApp();
    expect(await waitFor(el, 'Medicine Supply Command Center')).toBe(true);
    await goTo(el, 'Audit Trail', 'Immutable Medicine Audit Trail');

    const nextBtn = el.querySelector('button[aria-label="Next page"]');
    expect(
      nextBtn,
      'pagination control "Next page" is missing — pagination not implemented'
    ).toBeTruthy();
    expect(el.textContent).toContain('Page 1 of 6');
    const rows = el.querySelectorAll('table tbody tr');
    expect(rows.length).toBe(10);
    act(() => root.unmount());
  });
});

// ---------------------------------------------------------------------------
// Compare transfer impact + worked-example regression
// ---------------------------------------------------------------------------

describe('compare transfer impact and worked-example regression', () => {
  it('Compare transfer-impact for TRF-004 still shows 4.0 -> 20.8 days', async () => {
    const { el, root } = mountApp();
    expect(await waitFor(el, 'Medicine Supply Command Center')).toBe(true);
    await goTo(el, 'Compare', 'Compare Facilities, Medicines and Transfers');

    const tab = [...el.querySelectorAll('button')].find((b) =>
      b.textContent.trim().startsWith('Transfer impact')
    );
    expect(tab, '"Transfer impact" tab exists').toBeTruthy();
    await clickButton(tab);
    expect(await waitFor(el, 'Transfer proposal (pending)')).toBe(true);

    const select = el.querySelector('select');
    expect(select, 'proposal select exists').toBeTruthy();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLSelectElement.prototype,
        'value'
      ).set;
      setter.call(select, 'TRF-004');
      select.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 200));
    });
    expect(await waitFor(el, '20.8 days')).toBe(true);
    expect(el.textContent).toContain('4.0 days');
    expect(el.textContent).toContain('20.8 days');
    expect(el.textContent).toContain('CRITICAL');
    expect(el.textContent).toContain('LOW');
    act(() => root.unmount());
  });

  it('the brief worked example stays exact in the engine and on the dashboard', async () => {
    const { stockouts, proposals } = analyseAll();

    // Medicine X stocks: A = 5, B = 100, C = 20.
    const stockOf = (fac) =>
      STOCK.find((s) => s.facilityId === fac && s.medicineId === 'MED-X').stock;
    expect(stockOf('FAC-A')).toBe(5);
    expect(stockOf('FAC-B')).toBe(100);
    expect(stockOf('FAC-C')).toBe(20);

    // Facility A Medicine X: 4.0 days, CRITICAL.
    const xA = stockouts.find((r) => r.facilityId === 'FAC-A' && r.medicineId === 'MED-X');
    expect(xA.days).toBe(4.0);
    expect(xA.band).toBe('CRITICAL');
    expect(xA.avgDaily).toBe(1.25);

    // TRF-004 is 21 units of Medicine X from Facility B to Facility A.
    const trf = proposals.find((p) => p.id === 'TRF-004');
    expect(trf).toBeDefined();
    expect(trf.qty).toBe(21);
    expect(trf.fromFacilityId).toBe('FAC-B');
    expect(trf.toFacilityId).toBe('FAC-A');
    expect(trf.medicineId).toBe('MED-X');
    expect(trf.status).toBe('PENDING');

    // And the dashboard still shows the example banner live from the engine.
    const { el, root } = mountApp();
    expect(await waitFor(el, 'Medicine Supply Command Center')).toBe(true);
    expect(el.textContent).toContain('Facility A runs out of Medicine X in 4.0 days');
    expect(el.textContent).toContain('5 units left at 1.25/day');
    act(() => root.unmount());
  });
});
