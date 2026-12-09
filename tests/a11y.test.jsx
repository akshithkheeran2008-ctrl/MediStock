import { describe, it, expect, beforeEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { axe } from 'vitest-axe';
import * as matchers from 'vitest-axe/matchers';
import { AppProvider } from '../src/context/AppContext.jsx';
import App from '../src/App.jsx';
import Dashboard from '../src/pages/Dashboard.jsx';
import Stockouts from '../src/pages/Stockouts.jsx';
import Compare from '../src/pages/Compare.jsx';
import Expiry from '../src/pages/Expiry.jsx';
import Redistribution from '../src/pages/Redistribution.jsx';
import Procurement from '../src/pages/Procurement.jsx';
import Decisions from '../src/pages/Decisions.jsx';
import AuditTrail from '../src/pages/AuditTrail.jsx';
import HowItWorks from '../src/pages/HowItWorks.jsx';
import Simulation from '../src/pages/Simulation.jsx';
import Network from '../src/pages/Network.jsx';

// NOTE: vitest-axe 0.1.0 does NOT export toHaveNoViolations from its main
// entry — only `axe`/`configureAxe`. The matchers live at
// 'vitest-axe/matchers' (per the package README); importing
// toHaveNoViolations from 'vitest-axe' yields undefined and
// expect.extend(undefined) throws "Cannot convert undefined or null to
// object". So the matcher is imported from the subpath instead.
expect.extend(matchers);

// Automated accessibility audit (axe-core via vitest-axe, jsdom) plus
// keyboard-flow tests. Covers every routed page (App.jsx PAGES) and the
// two modal dialogs in their open state. jsdom caveat: axe cannot judge
// colour contrast there (it reports color-contrast as "incomplete", which
// logViolations prints), and native Enter/Space button activation is a
// browser behaviour jsdom does not simulate — keyboard tests therefore
// assert focusability/native-button semantics and activate via click(),
// the same activation a browser dispatches for Enter/Space on a button.
// Render pattern copied from tests/app-mount.test.jsx and
// tests/compare.test.jsx: AppProvider + createRoot/act, elements attached
// to document.body so axe can walk them.

/** Mount a React tree into an attached div; returns { el, root }. */
async function mount(tree) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => {
    root.render(tree);
  });
  return { el, root };
}

/** Poll until `needle` appears in `el` (lazy pages resolve via Suspense). */
async function waitForText(el, needle, tries = 30, delayMs = 200) {
  for (let i = 0; i < tries; i++) {
    if (el.textContent.includes(needle)) return true;
    await act(async () => {
      await new Promise((r) => setTimeout(r, delayMs));
    });
  }
  return el.textContent.includes(needle);
}

/** Log a compact violation summary so the raw run output carries the detail. */
function logViolations(label, results) {
  const summary = results.violations.map((v) => ({
    rule: v.id,
    impact: v.impact,
    description: v.description,
    nodes: v.nodes.map((n) => ({
      html: n.html,
      target: n.target,
      failureSummary: n.failureSummary
    }))
  }));
  // eslint-disable-next-line no-console
  console.log(
    `[a11y:${label}] violations=${results.violations.length}`,
    JSON.stringify(summary, null, 2)
  );
  // eslint-disable-next-line no-console
  console.log(
    `[a11y:${label}] incomplete=${results.incomplete.length}`,
    JSON.stringify(
      results.incomplete.map((v) => ({
        rule: v.id,
        impact: v.impact,
        description: v.description,
        nodes: v.nodes.map((n) => ({ html: n.html, target: n.target }))
      })),
      null,
      2
    )
  );
}

async function runAxe(label, el) {
  const results = await axe(el);
  logViolations(label, results);
  return results;
}

describe('axe accessibility audit', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    sessionStorage.clear();
  });

  it('full App shell (boot done, dashboard) has no axe violations', async () => {
    sessionStorage.setItem('medistock-boot', '1');
    const { el, root } = await mount(
      <AppProvider>
        <App />
      </AppProvider>
    );
    expect(await waitForText(el, 'Medicine Supply Command Center')).toBe(true);
    const results = await runAxe('app-shell', el);
    expect(results).toHaveNoViolations();
    act(() => root.unmount());
  });

  it('Dashboard page has no axe violations', async () => {
    const { el, root } = await mount(
      <AppProvider>
        <Dashboard />
      </AppProvider>
    );
    expect(el.textContent).toContain('Medicine Supply Command Center');
    const results = await runAxe('dashboard', el);
    expect(results).toHaveNoViolations();
    act(() => root.unmount());
  });

  it('Stockouts page has no axe violations', async () => {
    const { el, root } = await mount(
      <AppProvider>
        <Stockouts />
      </AppProvider>
    );
    expect(el.textContent).toContain('Which Medicines Run Out');
    const results = await runAxe('stockouts', el);
    expect(results).toHaveNoViolations();
    act(() => root.unmount());
  });

  it('Compare page has no axe violations', async () => {
    const { el, root } = await mount(
      <AppProvider>
        <Compare />
      </AppProvider>
    );
    expect(el.textContent).toContain('Compare Facilities, Medicines and Transfers');
    const results = await runAxe('compare', el);
    expect(results).toHaveNoViolations();
    act(() => root.unmount());
  });
});

// ---------------------------------------------------------------------------
// Remaining routed pages (previously only App shell / Dashboard / Stockouts /
// Compare were axe-covered). Titles are each page's SectionHeader <h1>.
// ---------------------------------------------------------------------------

const REMAINING_PAGES = [
  ['expiry', Expiry, 'Stop Medicines Expiring Unused'],
  ['redistribution', Redistribution, 'Move Surplus to Where It Runs Out'],
  ['procurement', Procurement, 'Order Before the Stockout — Not After'],
  ['decisions', Decisions, 'Why the Engine Decided That'],
  ['audit', AuditTrail, 'Immutable Medicine Audit Trail'],
  ['how', HowItWorks, 'How This Solves the Problem'],
  ['simulation', Simulation, 'What-If Scenario Simulation'],
  ['network', Network, 'Supply Network Visualization']
];

describe('axe accessibility audit — remaining pages', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    sessionStorage.clear();
    window.location.hash = '';
  });

  for (const [label, Page, title] of REMAINING_PAGES) {
    it(`${label} page has no axe violations`, async () => {
      const { el, root } = await mount(
        <AppProvider>
          <Page />
        </AppProvider>
      );
      expect(el.textContent).toContain(title);
      // Exactly one <h1> per page (SectionHeader), so heading order is sane
      // when the page is mounted inside the App shell.
      expect(el.querySelectorAll('h1')).toHaveLength(1);
      const results = await runAxe(label, el);
      expect(results).toHaveNoViolations();
      act(() => root.unmount());
    });
  }
});

// ---------------------------------------------------------------------------
// Keyboard flows. Complements tests/reference-upgrade.test.jsx (palette
// forward-Tab trap + Escape/focus-restore, More sheet Escape) and
// tests/final-hackathon.test.jsx (chatbot Escape) without duplicating them.
// ---------------------------------------------------------------------------

async function mountApp() {
  sessionStorage.setItem('medistock-boot', '1');
  const mounted = await mount(
    <AppProvider>
      <App />
    </AppProvider>
  );
  expect(await waitForText(mounted.el, 'Medicine Supply Command Center')).toBe(true);
  return mounted;
}

async function keyDown(key, options = {}) {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...options }));
    await new Promise((r) => setTimeout(r, 50));
  });
}

async function activate(element) {
  await act(async () => {
    element.click();
    await new Promise((r) => setTimeout(r, 100));
  });
}

describe('axe accessibility audit — open dialogs', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    sessionStorage.clear();
    window.location.hash = '';
  });

  it('open command palette has no axe violations', async () => {
    const { el, root } = await mountApp();
    await keyDown('k', { ctrlKey: true });
    expect(el.querySelector('[role="dialog"][aria-label="Command palette"]')).toBeTruthy();
    const results = await runAxe('command-palette-open', el);
    expect(results).toHaveNoViolations();
    act(() => root.unmount());
  });

  it('open mobile More sheet has no axe violations', async () => {
    const { el, root } = await mountApp();
    const moreButton = [...el.querySelectorAll('nav[aria-label="Primary"] button')].find(
      (b) => b.getAttribute('aria-label') === 'More options'
    );
    expect(moreButton).toBeTruthy();
    await activate(moreButton);
    expect(el.querySelector('[role="dialog"][aria-label="More options"]')).toBeTruthy();
    const results = await runAxe('more-sheet-open', el);
    expect(results).toHaveNoViolations();
    act(() => root.unmount());
  });
});

describe('keyboard flows', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    sessionStorage.clear();
    window.location.hash = '';
  });

  it('skip link is the first focusable element and targets a focusable main', async () => {
    const { el, root } = await mountApp();
    const skip = el.querySelector('a[href="#main-content"]');
    expect(skip, 'skip link exists').toBeTruthy();
    expect(skip.textContent).toContain('Skip to main content');
    const firstFocusable = el.querySelector(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled])'
    );
    expect(firstFocusable).toBe(skip);
    const main = el.querySelector('#main-content');
    expect(main).toBeTruthy();
    expect(main.getAttribute('tabindex')).toBe('-1');
    skip.focus();
    expect(document.activeElement).toBe(skip);
    act(() => root.unmount());
  });

  it('Ctrl+K opens the command palette, focuses its input, and Ctrl+K closes it', async () => {
    const { el, root } = await mountApp();
    await keyDown('k', { ctrlKey: true });
    const dialog = el.querySelector('[role="dialog"][aria-label="Command palette"]');
    expect(dialog).toBeTruthy();
    const input = dialog.querySelector('input[aria-label="Search modules, medicines, or actions"]');
    expect(document.activeElement).toBe(input);
    await keyDown('k', { ctrlKey: true });
    expect(el.querySelector('[role="dialog"][aria-label="Command palette"]')).toBeNull();
    act(() => root.unmount());
  });

  it('Shift+Tab from the first palette control wraps to the last (reverse trap)', async () => {
    const { el, root } = await mountApp();
    await keyDown('k', { ctrlKey: true });
    const dialog = el.querySelector('[role="dialog"][aria-label="Command palette"]');
    const focusable = [...dialog.querySelectorAll('button, input')].filter((n) => !n.disabled);
    expect(focusable.length).toBeGreaterThan(1);
    focusable[0].focus();
    expect(document.activeElement).toBe(focusable[0]);
    await keyDown('Tab', { shiftKey: true });
    expect(document.activeElement).toBe(focusable[focusable.length - 1]);
    expect(dialog.contains(document.activeElement)).toBe(true);
    act(() => root.unmount());
  });

  it('sidebar nav items are native focusable buttons and activation navigates', async () => {
    const { el, root } = await mountApp();
    const navBtn = [...el.querySelectorAll('aside button')].find((b) =>
      b.textContent.includes('Stockout Intelligence')
    );
    expect(navBtn, 'Stockouts nav button exists').toBeTruthy();
    expect(navBtn.tagName).toBe('BUTTON');
    expect(navBtn.disabled).toBe(false);
    expect(navBtn.tabIndex).toBe(0);
    navBtn.focus();
    expect(document.activeElement).toBe(navBtn);
    await activate(navBtn);
    expect(await waitForText(el, 'Which Medicines Run Out')).toBe(true);
    expect(window.location.hash).toBe('#/stockouts');
    act(() => root.unmount());
  });

  it('Compare mode toggles are focusable and aria-pressed follows activation', async () => {
    const { el, root } = await mount(
      <AppProvider>
        <Compare />
      </AppProvider>
    );
    const tabs = [...el.querySelectorAll('[aria-label="Compare modes"] button[aria-pressed]')];
    expect(tabs.length).toBeGreaterThan(1);
    const medicineTab = tabs.find((t) => t.textContent.trim() === 'Medicine');
    expect(medicineTab).toBeTruthy();
    expect(medicineTab.tagName).toBe('BUTTON');
    medicineTab.focus();
    expect(document.activeElement).toBe(medicineTab);
    await activate(medicineTab);
    expect(medicineTab.getAttribute('aria-pressed')).toBe('true');
    for (const tab of tabs.filter((t) => t !== medicineTab)) {
      expect(tab.getAttribute('aria-pressed')).toBe('false');
    }
    act(() => root.unmount());
  });

  it('Network facility buttons are focusable and aria-pressed follows activation', async () => {
    const { el, root } = await mount(
      <AppProvider>
        <Network />
      </AppProvider>
    );
    const buttons = [...el.querySelectorAll('button[aria-pressed]')];
    expect(buttons.length).toBeGreaterThan(1);
    const target = buttons.find((b) => b.getAttribute('aria-pressed') === 'false');
    expect(target).toBeTruthy();
    target.focus();
    expect(document.activeElement).toBe(target);
    await activate(target);
    expect(target.getAttribute('aria-pressed')).toBe('true');
    expect(buttons.filter((b) => b.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
    act(() => root.unmount());
  });
});
