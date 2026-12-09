import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

/**
 * Real-browser accessibility audit (axe-core in Chromium).
 *
 * Unlike the jsdom suite (tests/a11y.test.jsx), a real browser lets axe
 * judge colour contrast, so this spec runs the WCAG 2.0/2.1 A+AA rule
 * sets — including `color-contrast` — on every routed page. axe-core is
 * already a devDependency; @axe-core/playwright is not installed, so the
 * axe source is injected with page.addScriptTag instead of adding a
 * package. Reduced motion is emulated so opacity animations (ticker,
 * pulsing indicators) cannot make contrast sampling nondeterministic.
 */
const AXE_PATH = fileURLToPath(new URL('../node_modules/axe-core/axe.min.js', import.meta.url));

// The app ships a strict CSP (script-src 'self'), which blocks injecting
// axe as an inline script. bypassCSP is a test-context-only switch; the
// shipped CSP is untouched.
test.use({ bypassCSP: true });

// Route id (hash) -> the page's <h1> text, proving the lazy page mounted.
const PAGES = [
  ['dashboard', 'Medicine Supply Command Center'],
  ['stockouts', 'Which Medicines Run Out'],
  ['expiry', 'Stop Medicines Expiring Unused'],
  ['redistribution', 'Move Surplus to Where It Runs Out'],
  ['compare', 'Compare Facilities, Medicines and Transfers'],
  ['procurement', 'Order Before the Stockout'],
  ['decisions', 'Why the Engine Decided That'],
  ['simulation', 'What-If Scenario Simulation'],
  ['network', 'Supply Network Visualization'],
  ['audit', 'Immutable Medicine Audit Trail'],
  ['how', 'How This Solves the Problem']
];

test.describe('axe accessibility audit (real browser, incl. color-contrast)', () => {
  for (const [route, heading] of PAGES) {
    test(`${route} page has no WCAG A/AA axe violations`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.addInitScript(() => sessionStorage.setItem('medistock-boot', '1'));
      await page.goto(`/#/${route}`);
      await expect(page.getByRole('heading', { name: new RegExp(heading) }).first()).toBeVisible();

      await page.addScriptTag({ path: AXE_PATH });
      const results = await page.evaluate(async () => {
        // eslint-disable-next-line no-undef
        return await axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }
        });
      });

      const summary = results.violations.map((v) => ({
        rule: v.id,
        impact: v.impact,
        nodes: v.nodes.map((n) => ({
          target: n.target,
          html: n.html.slice(0, 200),
          failureSummary: n.failureSummary
        }))
      }));
      // Per-page counts land in the run output for before/after reporting.
      // eslint-disable-next-line no-console -- per-page counts for reporting
      console.log(
        `[axe-e2e:${route}] violations=${summary.length} ` +
          `nodes=${summary.reduce((s, v) => s + v.nodes.length, 0)} ` +
          `incomplete=${results.incomplete.map((v) => v.id).join(',') || 'none'}`
      );
      expect(summary, JSON.stringify(summary, null, 2)).toEqual([]);
    });
  }
});
