import { test, expect } from '@playwright/test';

async function enterApp(page, hash = '#/dashboard') {
  await page.goto(`/${hash}`);
  const skip = page.getByRole('button', { name: /skip boot sequence/i });
  await skip.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  if (await skip.isVisible().catch(() => false)) {
    await skip.click();
  }
}

test.describe('MediStock real-browser flows (simulated data)', () => {
  test('boot screen loads and dashboard renders', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText(/MEDISTOCK/i).first()).toBeVisible();
    await enterApp(page);
    await expect(page.getByText('Medicine Supply Command Center')).toBeVisible();
    await expect(page.getByText(/simulated data only/i).first()).toBeVisible();
  });

  test('approving TRF-004 executes once and duplicate approval is unavailable', async ({
    page
  }) => {
    await enterApp(page, '#/redistribution');
    await expect(page.getByRole('heading', { name: 'Transfer Proposals' })).toBeVisible();
    const card = page
      .locator('div.rounded-lg', { hasText: 'TRF-004' })
      .filter({ hasText: 'Medicine X' })
      .last();
    await card.getByRole('button', { name: /^Approve$/ }).click();
    await expect(page.getByText(/Transfer approved and executed/i)).toBeVisible();
    await expect(page.getByText('APPROVED').first()).toBeVisible();
    // The decided card no longer offers Approve, so it cannot execute twice.
    await expect(card.getByRole('button', { name: /^Approve$/ })).toHaveCount(0);
  });

  test('denying a transfer records DENIED without executing', async ({ page }) => {
    await enterApp(page, '#/redistribution');
    const card = page
      .locator('div.rounded-lg', { hasText: 'TRF-004' })
      .filter({ hasText: 'Medicine X' })
      .last();
    await card.getByRole('button', { name: /^Deny$/ }).click();
    await expect(page.getByText(/Transfer denied/i)).toBeVisible();
    await expect(page.getByText('DENIED').first()).toBeVisible();
  });

  test('simulation controls update baseline vs simulated table and announce', async ({ page }) => {
    await enterApp(page, '#/simulation');
    await expect(page.getByText('What-If Scenario Simulation')).toBeVisible();
    await page.getByLabel(/Demand change/).fill('50');
    await expect(page.getByRole('table', { name: /Baseline versus simulated/ })).toBeVisible();
    await page.getByRole('button', { name: /Announce simulation result/ }).click();
    await expect(page.getByText(/Simulation complete/).first()).toBeVisible();
  });

  test('network facility selection works by keyboard', async ({ page }) => {
    await enterApp(page, '#/network');
    await expect(page.getByText('Supply Network Visualization')).toBeVisible();
    const facilityB = page.getByRole('button', { name: /Select Facility B/ });
    await facilityB.focus();
    await expect(facilityB).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(facilityB).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText(/Community Health Centre, Kadur/)).toBeVisible();
  });
});
