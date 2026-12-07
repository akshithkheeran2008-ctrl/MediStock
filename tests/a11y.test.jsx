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

// NOTE: vitest-axe 0.1.0 does NOT export toHaveNoViolations from its main
// entry — only `axe`/`configureAxe`. The matchers live at
// 'vitest-axe/matchers' (per the package README); importing
// toHaveNoViolations from 'vitest-axe' yields undefined and
// expect.extend(undefined) throws "Cannot convert undefined or null to
// object". So the matcher is imported from the subpath instead.
expect.extend(matchers);

// Automated accessibility audit (axe-core via vitest-axe, jsdom).
// Read-only diagnostic: reports violations, fixes nothing.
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
  console.log(`[a11y:${label}] violations=${results.violations.length}`, JSON.stringify(summary, null, 2));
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
