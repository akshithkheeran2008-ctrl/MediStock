import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { AppProvider, useSupply, useUi } from '../src/context/AppContext.jsx';
import App from '../src/App.jsx';
import { analyseAll } from '../src/services/index.js';
import { verifyChain, appendEntry, hashEntry, GENESIS_HASH } from '../src/services/audit.js';
import { escapeHtml, stripHtmlTags, sanitizeInput } from '../src/utils/sanitize.js';

// Security tests — sanitization, XSS neutralization through the real UI,
// and the tamper-evident audit chain. sanitize.js exports ONLY
// escapeHtml / stripHtmlTags / sanitizeInput under test here (the citizen
// report validator and crypto re-exports are intentionally not tested).

// ---------------------------------------------------------------------------
// Shared mount helpers
// ---------------------------------------------------------------------------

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

async function setInputValue(input, value) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value'
    ).set;
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 100));
  });
}

/** Renders a probe that exposes the live supply + UI hook values so the
 *  decideProposal contract can be driven without going through the UI. */
let probe = null;
function Probe() {
  const supply = useSupply();
  const ui = useUi();
  probe = { supply, ui };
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
  window.location.hash = '';
  probe = null;
});

afterEach(() => {
  document.body.innerHTML = '';
});

// ---------------------------------------------------------------------------
// escapeHtml
// ---------------------------------------------------------------------------

describe('escapeHtml', () => {
  it('escapes every dangerous character: < > & " \' / `', () => {
    expect(escapeHtml('<')).toBe('&lt;');
    expect(escapeHtml('>')).toBe('&gt;');
    expect(escapeHtml('&')).toBe('&amp;');
    expect(escapeHtml('"')).toBe('&quot;');
    expect(escapeHtml("'")).toBe('&#x27;');
    expect(escapeHtml('/')).toBe('&#x2F;');
    expect(escapeHtml('`')).toBe('&#x60;');
  });

  it('escapes a full hostile string in one pass', () => {
    expect(escapeHtml('<a href="x">&\'`/')).toBe(
      '&lt;a href=&quot;x&quot;&gt;&amp;&#x27;&#x60;&#x2F;'
    );
    expect(escapeHtml('<script>alert(1)</script>')).toBe(
      '&lt;script&gt;alert(1)&lt;&#x2F;script&gt;'
    );
  });

  it('leaves safe text untouched and returns empty for non-strings', () => {
    expect(escapeHtml('Paracetamol 500mg')).toBe('Paracetamol 500mg');
    expect(escapeHtml('')).toBe('');
    expect(escapeHtml(123)).toBe('');
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
  });
});

// ---------------------------------------------------------------------------
// stripHtmlTags
// ---------------------------------------------------------------------------

describe('stripHtmlTags', () => {
  it('removes <script> blocks including their contents', () => {
    expect(stripHtmlTags('<script>alert(1)</script>hello')).toBe('hello');
    expect(stripHtmlTags('before<script>alert(1)</script>after')).toBe('beforeafter');
    expect(stripHtmlTags('<SCRIPT>alert(1)</SCRIPT>ok')).toBe('ok');
    expect(stripHtmlTags('<script src="evil.js"></script>ok')).toBe('ok');
  });

  it('removes <style> blocks including their contents', () => {
    expect(stripHtmlTags('<style>.x{color:red}</style>hello')).toBe('hello');
    expect(stripHtmlTags('<STYLE>a{}</STYLE>ok')).toBe('ok');
  });

  it('strips ordinary tags but keeps their text', () => {
    expect(stripHtmlTags('<b>bold</b> and <i>italic</i>')).toBe('bold and italic');
    expect(stripHtmlTags('<img src=x onerror=alert(1)>after')).toBe('after');
    expect(stripHtmlTags('<a href="https://example.com">link</a>')).toBe('link');
  });

  it('leaves plain text untouched and returns empty for non-strings', () => {
    expect(stripHtmlTags('plain text')).toBe('plain text');
    expect(stripHtmlTags('')).toBe('');
    expect(stripHtmlTags(null)).toBe('');
  });
});

// ---------------------------------------------------------------------------
// sanitizeInput
// ---------------------------------------------------------------------------

describe('sanitizeInput', () => {
  it('strips javascript: and data: URI schemes', () => {
    expect(sanitizeInput('javascript:alert(1)')).toBe('alert(1)');
    expect(sanitizeInput('JaVaScRiPt:alert(1)')).toBe('alert(1)');
    expect(sanitizeInput('data:text/html,hello')).toBe('text/html,hello');
    expect(sanitizeInput('vbscript:msgbox(1)')).toBe('msgbox(1)');
  });

  it('removes on*= event handlers', () => {
    expect(sanitizeInput('hello" onmouseover="alert(1)')).not.toContain('onmouseover=');
    expect(sanitizeInput('x onerror = alert(1)')).not.toContain('onerror');
    expect(sanitizeInput('<img src=x onerror=alert(1)>')).not.toContain('onerror');
  });

  it('strips tags first, so a script payload leaves no markup behind', () => {
    const out = sanitizeInput('<script>alert(1)</script>');
    expect(out).not.toContain('<');
    expect(out).not.toContain('script');
  });

  it('truncates to maxLength (default 500, or the given limit)', () => {
    expect(sanitizeInput('a'.repeat(600))).toHaveLength(500);
    expect(sanitizeInput('a'.repeat(20), 10)).toHaveLength(10);
    expect(sanitizeInput('short', 10)).toBe('short');
  });

  it('returns empty for empty / non-string input', () => {
    expect(sanitizeInput('')).toBe('');
    expect(sanitizeInput(null)).toBe('');
    expect(sanitizeInput(42)).toBe('');
  });
});

// ---------------------------------------------------------------------------
// Hostile input through the real Stockouts search
// ---------------------------------------------------------------------------

describe('hostile search input through the Stockouts UI', () => {
  it('typing <script>alert(1)</script> produces no executable markup', async () => {
    sessionStorage.setItem('medistock-boot', '1');
    const { el, root } = mountApp();
    expect(await waitFor(el, 'Medicine Supply Command Center')).toBe(true);

    const navBtn = [...el.querySelectorAll('aside button')].find((b) =>
      b.textContent.includes('Stockout Intelligence')
    );
    expect(navBtn, 'Stockouts nav button exists').toBeTruthy();
    await clickButton(navBtn);
    expect(await waitFor(el, 'Which Medicines Run Out')).toBe(true);

    const input = el.querySelector('input[aria-label="Search stockout predictions"]');
    expect(input, 'Stockouts search input exists').toBeTruthy();
    await setInputValue(input, '<script>alert(1)</script>');

    // The sanitized value must contain no angle brackets or script text.
    expect(input.value).not.toContain('<');
    expect(input.value).not.toContain('>');
    expect(input.value.toLowerCase()).not.toContain('script');
    // No <script> element exists anywhere in the rendered page.
    expect(el.querySelectorAll('script')).toHaveLength(0);
    expect(el.innerHTML).not.toContain('<script');
    // The page is still functional: the hostile term sanitizes to an empty
    // search, so page 1 of the full 81-pair list is shown again.
    expect(el.textContent).toContain('Showing 10 of 81 pairs');
    expect(el.textContent).toContain('Page 1 of 9');
    act(() => root.unmount());
  });

  it('a javascript: URI typed into the search is neutralized, not rendered', async () => {
    sessionStorage.setItem('medistock-boot', '1');
    const { el, root } = mountApp();
    expect(await waitFor(el, 'Medicine Supply Command Center')).toBe(true);
    const navBtn = [...el.querySelectorAll('aside button')].find((b) =>
      b.textContent.includes('Stockout Intelligence')
    );
    await clickButton(navBtn);
    expect(await waitFor(el, 'Which Medicines Run Out')).toBe(true);
    const input = el.querySelector('input[aria-label="Search stockout predictions"]');
    await setInputValue(input, 'javascript:alert(1)');
    expect(input.value.toLowerCase()).not.toContain('javascript:');
    expect(el.querySelectorAll('script')).toHaveLength(0);
    act(() => root.unmount());
  });
});

// ---------------------------------------------------------------------------
// Audit hash chain
// ---------------------------------------------------------------------------

describe('audit hash chain', () => {
  it('verifyChain is true on the intact 58-entry seeded log', () => {
    const { auditLog } = analyseAll();
    expect(auditLog).toHaveLength(58);
    const result = verifyChain(auditLog);
    expect(result.intact).toBe(true);
    expect(result.brokenIndex).toBe(-1);
    expect(result.reason).toBeNull();
  });

  it('verifyChain is false after mutating one entry, at the right index', () => {
    const { auditLog } = analyseAll();
    const tampered = auditLog.map((e) => ({ ...e }));
    tampered[2] = { ...tampered[2], action: '[TAMPERED] Altered audit entry' };
    const result = verifyChain(tampered);
    expect(result.intact).toBe(false);
    expect(result.brokenIndex).toBe(2);
    expect(result.reason).toContain('MS-0003');
  });

  it('verifyChain is false when a prevHash link is broken', () => {
    const { auditLog } = analyseAll();
    const tampered = auditLog.map((e) => ({ ...e }));
    tampered[10] = { ...tampered[10], prevHash: 'f'.repeat(64) };
    const result = verifyChain(tampered);
    expect(result.intact).toBe(false);
    expect(result.brokenIndex).toBe(10);
  });

  it('appendEntry chains hashes: each entry links to the previous hash', () => {
    let log = [];
    log = appendEntry(log, {
      id: 'MS-0001',
      ts: 1,
      actor: 'System',
      action: 'first',
      target: 'T',
      type: 'system'
    });
    expect(log).toHaveLength(1);
    expect(log[0].prevHash).toBe(GENESIS_HASH);
    expect(log[0].hash).toMatch(/^[0-9a-f]{64}$/);
    expect(log[0].hash).toBe(
      hashEntry(GENESIS_HASH, {
        id: 'MS-0001',
        ts: 1,
        actor: 'System',
        action: 'first',
        target: 'T',
        type: 'system'
      })
    );

    log = appendEntry(log, {
      id: 'MS-0002',
      ts: 2,
      actor: 'AI Engine',
      action: 'second',
      target: 'T',
      type: 'agent'
    });
    expect(log).toHaveLength(2);
    expect(log[1].prevHash).toBe(log[0].hash);
    expect(log[1].hash).not.toBe(log[0].hash);
    expect(verifyChain(log).intact).toBe(true);
  });

  it('appendEntry does not mutate the input log', () => {
    const { auditLog } = analyseAll();
    const next = appendEntry(auditLog, {
      id: 'MS-0059',
      ts: 3,
      actor: 'Pharmacist (Authorised)',
      action: 'test',
      target: 'T',
      type: 'human'
    });
    expect(auditLog).toHaveLength(58);
    expect(next).toHaveLength(59);
    expect(next[58].prevHash).toBe(auditLog[57].hash);
    expect(verifyChain(next).intact).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// decideProposal audit writes (hook level, via the live provider)
// ---------------------------------------------------------------------------

describe('decideProposal audit entries', () => {
  it('approving TRF-004 writes exactly one entry with the right actor/action', async () => {
    const { root } = mountProbe();
    expect(probe.ui.auditLogs).toHaveLength(58);
    await act(async () => {
      probe.supply.decideProposal('TRF-004', 'approve');
    });
    expect(probe.supply.proposals.find((p) => p.id === 'TRF-004').status).toBe('APPROVED');
    expect(probe.ui.auditLogs).toHaveLength(59);
    const entry = probe.ui.auditLogs[58];
    expect(entry.actor).toBe('Pharmacist (Authorised)');
    expect(entry.action).toBe(
      'Approved transfer TRF-004: 21 units of Medicine X from Facility B to Facility A'
    );
    expect(entry.target).toBe('Medicine X @ Facility A');
    expect(entry.type).toBe('human');
    expect(verifyChain(probe.ui.auditLogs).intact).toBe(true);
    act(() => root.unmount());
  });

  it('denying TRF-004 writes exactly one entry with the right actor/action', async () => {
    const { root } = mountProbe();
    await act(async () => {
      probe.supply.decideProposal('TRF-004', 'deny');
    });
    expect(probe.supply.proposals.find((p) => p.id === 'TRF-004').status).toBe('DENIED');
    expect(probe.ui.auditLogs).toHaveLength(59);
    const entry = probe.ui.auditLogs[58];
    expect(entry.actor).toBe('Pharmacist (Authorised)');
    expect(entry.action).toBe(
      'Denied transfer TRF-004: 21 units of Medicine X from Facility B to Facility A'
    );
    expect(entry.type).toBe('human');
    expect(verifyChain(probe.ui.auditLogs).intact).toBe(true);
    act(() => root.unmount());
  });

  it('a second decision on an already-decided proposal writes nothing', async () => {
    const { root } = mountProbe();
    await act(async () => {
      probe.supply.decideProposal('TRF-004', 'approve');
    });
    expect(probe.ui.auditLogs).toHaveLength(59);
    await act(async () => {
      probe.supply.decideProposal('TRF-004', 'approve');
    });
    expect(probe.ui.auditLogs).toHaveLength(59);
    expect(probe.supply.proposals.find((p) => p.id === 'TRF-004').status).toBe('APPROVED');
    act(() => root.unmount());
  });

  it('an unknown proposal id writes nothing', async () => {
    const { root } = mountProbe();
    await act(async () => {
      probe.supply.decideProposal('TRF-999', 'approve');
    });
    expect(probe.ui.auditLogs).toHaveLength(58);
    expect(probe.ui.toasts).toHaveLength(0);
    act(() => root.unmount());
  });

  it("any decision value other than 'approve'/'deny' is ignored entirely", async () => {
    const { root } = mountProbe();
    for (const bad of ['maybe', 'APPROVE', '', 'approved', null, undefined]) {
      await act(async () => {
        probe.supply.decideProposal('TRF-004', bad);
      });
      expect(
        probe.supply.proposals.find((p) => p.id === 'TRF-004').status,
        `decision ${JSON.stringify(bad)} must leave TRF-004 PENDING`
      ).toBe('PENDING');
      expect(
        probe.ui.auditLogs,
        `decision ${JSON.stringify(bad)} must not write an audit entry`
      ).toHaveLength(58);
      expect(
        probe.ui.toasts,
        `decision ${JSON.stringify(bad)} must not show a toast`
      ).toHaveLength(0);
    }
    act(() => root.unmount());
  });
});
