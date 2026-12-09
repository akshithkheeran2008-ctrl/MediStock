import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AppProvider } from '../src/context/AppContext.jsx';
import App from '../src/App.jsx';
import { FACILITIES, MEDICINES, STOCK } from '../src/data/index.js';
import { analyseAll } from '../src/services/index.js';
import {
  hasPrototypePollutionKey,
  validateBoundedNumber,
  validateInventoryDataset,
  validateSafeIdentifier,
  validateSearchQuery,
  validateTransferDecision,
  validateTransferQuantity
} from '../src/security/validators.js';

// Regression coverage for the MedPulse Grid-inspired engineering pass:
// strict boundary validation, dialog accessibility, security headers, and
// indexed-engine scaling. These tests intentionally assert behaviour, not
// implementation details copied from the reference project.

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
      await new Promise((resolve) => setTimeout(resolve, 200));
    });
  }
  return el.textContent.includes(text);
}

async function click(element) {
  await act(async () => {
    element.click();
    await new Promise((resolve) => setTimeout(resolve, 100));
  });
}

async function keyDown(key, options = {}) {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...options }));
    await new Promise((resolve) => setTimeout(resolve, 50));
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

describe('structured boundary validators', () => {
  it('rejects prototype-polluting keys, cycles, and excessive nesting', () => {
    const polluted = JSON.parse('{"safe":1,"nested":{"__proto__":{"polluted":true}}}');
    expect(hasPrototypePollutionKey(polluted)).toBe(true);
    expect({}.polluted).toBeUndefined();

    const cyclic = { name: 'loop' };
    cyclic.self = cyclic;
    expect(hasPrototypePollutionKey(cyclic)).toBe(true);

    let deep = { value: 1 };
    for (let i = 0; i < 12; i++) deep = { next: deep };
    expect(hasPrototypePollutionKey(deep)).toBe(true);
    expect(hasPrototypePollutionKey({ safe: [{ nested: true }] })).toBe(false);
  });

  it('validates bounded numbers, identifiers, decisions, and transfer quantities', () => {
    expect(validateBoundedNumber(5, { label: 'Stock', min: 0, max: 10 })).toEqual({
      ok: true,
      value: 5
    });
    expect(validateBoundedNumber(Number.NaN, { label: 'Stock', min: 0, max: 10 }).ok).toBe(false);
    expect(validateBoundedNumber(Infinity, { label: 'Stock', min: 0, max: 10 }).ok).toBe(false);
    expect(validateBoundedNumber(1.5, { label: 'Stock', min: 0, max: 10, integer: true }).ok).toBe(
      false
    );

    expect(validateSafeIdentifier('FAC-A', 'Facility id')).toEqual({ ok: true, value: 'FAC-A' });
    expect(validateSafeIdentifier('../FAC-A', 'Facility id').ok).toBe(false);
    expect(validateSafeIdentifier('FAC A', 'Facility id').ok).toBe(false);

    expect(validateTransferDecision('approve')).toEqual({ ok: true, value: 'approve' });
    expect(validateTransferDecision('approved').ok).toBe(false);
    expect(validateTransferQuantity(21, 25)).toEqual({ ok: true, value: 21 });
    expect(validateTransferQuantity(26, 25).ok).toBe(false);
    expect(validateTransferQuantity(0, 25).ok).toBe(false);
  });

  it('normalizes hostile search text and enforces the search bound', () => {
    const result = validateSearchQuery('<script>alert(1)</script>Medicine\u0000 X');
    expect(result.ok).toBe(true);
    expect(result.value).not.toContain('<script');
    expect(result.value).not.toContain('\u0000');
    expect(validateSearchQuery('x'.repeat(500)).value).toHaveLength(200);
    expect(validateSearchQuery(42).ok).toBe(false);
  });

  it('validates cross-references, duplicate batches, coordinates, and batch totals', () => {
    expect(validateInventoryDataset(STOCK, FACILITIES, MEDICINES)).toEqual([]);

    const facilities = FACILITIES.map((facility) => ({ ...facility }));
    facilities[0].lat = 999;
    const medicines = MEDICINES.map((medicine) => ({ ...medicine }));
    medicines[0].leadTimeDays = Infinity;
    const stock = STOCK.map((record) => ({
      ...record,
      history: [...record.history],
      batches: record.batches.map((batch) => ({ ...batch }))
    }));
    stock[0].batches[0].qty += 1;
    stock[1].batches[0].batchId = stock[0].batches[0].batchId;
    stock[2].history[0] = Number.NaN;

    const issues = validateInventoryDataset(stock, facilities, medicines).map(
      (issue) => issue.issue
    );
    expect(issues.some((issue) => /latitude/i.test(issue))).toBe(true);
    expect(issues.some((issue) => /lead time/i.test(issue))).toBe(true);
    expect(issues.some((issue) => /does not match stock/i.test(issue))).toBe(true);
    expect(issues.some((issue) => /duplicate batch/i.test(issue))).toBe(true);
    expect(issues.some((issue) => /consumption history/i.test(issue))).toBe(true);
  });

  it('analyseAll reports invalid input instead of crashing or poisoning results', () => {
    const invalid = analyseAll(null);
    expect(invalid.stockouts).toEqual([]);
    expect(invalid.validationIssues.length).toBeGreaterThan(0);
    expect(invalid.kpis.totalPairs).toBe(0);

    const valid = analyseAll();
    expect(valid.validationIssues).toEqual([]);
    expect(valid.stockouts).toHaveLength(81);
  });

  it('keeps the deterministic seed snapshot immutable', () => {
    expect(Object.isFrozen(FACILITIES)).toBe(true);
    expect(Object.isFrozen(MEDICINES)).toBe(true);
    expect(Object.isFrozen(STOCK)).toBe(true);
    expect(Object.isFrozen(STOCK[0])).toBe(true);
    expect(Object.isFrozen(STOCK[0].history)).toBe(true);
    expect(Object.isFrozen(STOCK[0].batches)).toBe(true);
  });
});

describe('dialog and announcement accessibility', () => {
  it('command palette is a modal dialog, traps Tab, shows real days, and restores focus', async () => {
    const { el, root } = mountApp();
    expect(await waitFor(el, 'Medicine Supply Command Center')).toBe(true);

    const searchButton = el.querySelector('button[aria-label="Search"]');
    expect(searchButton).toBeTruthy();
    searchButton.focus();
    await click(searchButton);

    const dialog = el.querySelector('[role="dialog"][aria-label="Command palette"]');
    expect(dialog).toBeTruthy();
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const input = dialog.querySelector('input[aria-label="Search modules, medicines, or actions"]');
    expect(document.activeElement).toBe(input);
    expect(dialog.textContent).toContain('worst:');
    expect(dialog.textContent).not.toContain('undefined days left');

    const focusable = [...dialog.querySelectorAll('button, input')].filter(
      (element) => !element.disabled
    );
    const last = focusable[focusable.length - 1];
    last.focus();
    await keyDown('Tab');
    expect(document.activeElement).toBe(input);

    await keyDown('Escape');
    expect(el.querySelector('[role="dialog"][aria-label="Command palette"]')).toBeNull();
    expect(document.activeElement).toBe(searchButton);
    act(() => root.unmount());
  });

  it('mobile More sheet is modal, focuses Close, and closes with Escape', async () => {
    const { el, root } = mountApp();
    expect(await waitFor(el, 'Medicine Supply Command Center')).toBe(true);

    const moreButton = [...el.querySelectorAll('nav[aria-label="Primary"] button')].find(
      (button) => button.getAttribute('aria-label') === 'More options'
    );
    expect(moreButton).toBeTruthy();
    moreButton.focus();
    await click(moreButton);

    const dialog = el.querySelector('[role="dialog"][aria-label="More options"]');
    expect(dialog).toBeTruthy();
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(document.activeElement.getAttribute('aria-label')).toBe('Close');

    await keyDown('Escape');
    expect(el.querySelector('[role="dialog"][aria-label="More options"]')).toBeNull();
    expect(document.activeElement).toBe(moreButton);
    act(() => root.unmount());
  });

  it('toast region announces status updates politely', async () => {
    const { el, root } = mountApp();
    expect(await waitFor(el, 'Medicine Supply Command Center')).toBe(true);
    expect(el.querySelector('[aria-live="polite"]')).toBeTruthy();
    act(() => root.unmount());
  });
});

describe('security headers and indexed-engine performance', () => {
  it('ships a restrictive CSP and allows geolocation only for this origin', () => {
    const index = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
    const vercel = readFileSync(join(process.cwd(), 'vercel.json'), 'utf8');
    const netlify = readFileSync(join(process.cwd(), 'netlify.toml'), 'utf8');

    for (const content of [index, vercel, netlify]) {
      expect(content).toContain("default-src 'self'");
      expect(content).toContain("script-src 'self'");
      expect(content).toContain("object-src 'none'");
      expect(content).toContain("base-uri 'self'");
      expect(content).toContain("form-action 'self'");
    }
    expect(vercel).toContain('geolocation=(self)');
    expect(netlify).toContain('geolocation=(self)');
    expect(vercel).not.toContain('geolocation=()');
    expect(netlify).not.toContain('geolocation=()');
  });

  it('scales the indexed analysis to a replicated 4,050-record snapshot', () => {
    const replicated = Array.from({ length: 50 }, () => STOCK).flat();
    const started = performance.now();
    const result = analyseAll(replicated);
    const elapsedMs = performance.now() - started;

    expect(result.stockouts).toHaveLength(4050);
    expect(result.proposals.length).toBeGreaterThan(0);
    // Generous ceiling for shared CI machines; the point is to catch an
    // accidental return to repeated full-list scans, not to benchmark hardware.
    expect(elapsedMs).toBeLessThan(5000);
  });
});
