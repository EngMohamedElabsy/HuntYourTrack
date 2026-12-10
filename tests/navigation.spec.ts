import { test, expect } from '@playwright/test';

test('theme switch is reachable, labelled, and actually switches the theme', async ({ page }) => {
  await page.goto('/index.html');
  const before = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));

  const headerToggle = page.locator('#hyt-theme-btn');
  if (await headerToggle.isVisible()) {
    // Icon-only control: a vector glyph and a name a screen reader can read.
    expect(await headerToggle.locator('svg, i, img').count()).toBeGreaterThanOrEqual(1);
    const ariaLabel = await headerToggle.getAttribute('aria-label');
    const title = await headerToggle.getAttribute('title');
    expect(ariaLabel || title).toBeTruthy();
    await headerToggle.click();
  } else if (await page.locator('#hyt-mobile-theme-btn').isVisible()) {
    /* On a phone the bar carries its own theme control now that the hamburger has left it, so
       the control is reached in the bar rather than through the drawer. The assertions are the
       same ones: a vector glyph, a name, and a theme that actually changes. */
    const barToggle = page.locator('#hyt-mobile-theme-btn');
    expect(await barToggle.locator('svg, i, img').count()).toBeGreaterThanOrEqual(1);
    expect((await barToggle.getAttribute('aria-label')) || (await barToggle.getAttribute('title'))).toBeTruthy();
    await barToggle.click();
  } else {
    // Below the mobile breakpoint the header cluster is hidden and the drawer
    // carries the same control (frontend/index.html, #mobile-drawer). Asserting
    // the header button here would fail on a phone for a design that is fine.
    await page.locator('#mobile-toggle').click();
    const drawerToggle = page.locator('#mobile-drawer button[aria-label="Toggle Dark/Light Mode"]');
    await expect(drawerToggle).toBeVisible();
    expect(await drawerToggle.locator('svg, i, img').count()).toBeGreaterThanOrEqual(1);
    await drawerToggle.click();
  }

  await expect.poll(
    () => page.evaluate(() => document.documentElement.getAttribute('data-theme')),
    { timeout: 5000 },
  ).not.toBe(before);
  const after = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  expect(['light', 'dark']).toContain(after);
});
