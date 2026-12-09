import { test, expect } from '@playwright/test';

test.describe('responsive layout (mobile viewport)', () => {
  test('dashboard and network fallback render on a phone viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/#/dashboard');
    const skip = page.getByRole('button', { name: /skip boot sequence/i });
    await skip.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    if (await skip.isVisible().catch(() => false)) await skip.click();
    await expect(page.getByText('Medicine Supply Command Center')).toBeVisible();
    await page.goto('/#/network');
    await expect(page.getByText('Supply Network Visualization')).toBeVisible();
    await expect(page.getByText('Network list (mobile fallback)')).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
    );
    expect(overflow).toBe(false);
  });
});
