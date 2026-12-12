import { test, expect, Page } from '@playwright/test';

const PAGES = [
  '/pages/courses.html',
  '/pages/internships.html',
  '/pages/jobs.html',
  '/pages/providers.html',
];
const VIEWPORTS = [
  { label: '1440', width: 1440, height: 900 },
  { label: '375', width: 375, height: 812 },
];
const THEMES = ['light', 'dark'];

async function openRailIfFolded(page: Page) {
  const fold = page.locator('.hyt-filter-toggle, .hyt-filters-toggle').first();
  if (await fold.isVisible().catch(() => false)) {
    await fold.click();
    await expect(fold).toHaveAttribute('aria-expanded', 'true');
  }
}

for (const path of PAGES) {
  for (const viewport of VIEWPORTS) {
    for (const theme of THEMES) {
      test(`${path} custom filter menus open at ${viewport.label}px in ${theme} theme`, async ({ page }, testInfo) => {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.goto(path);
        await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
        await openRailIfFolded(page);
        await expect(page.locator('.hyt-menu-trigger').first()).toBeVisible({ timeout: 20000 });

        const triggers = page.locator('.hyt-filter-toolbar .hyt-menu-trigger');
        const count = await triggers.count();
        expect(count, 'all filter selects use the custom menu trigger').toBeGreaterThan(0);
        for (let i = 0; i < count; i++) {
          const trigger = triggers.nth(i);
          await trigger.click();
          await expect(trigger).toHaveAttribute('aria-expanded', 'true');
          const id = await trigger.getAttribute('aria-controls');
          const panel = page.locator(`#${id}`);
          await expect(panel).toBeVisible();
          const animation = await panel.evaluate((el) => getComputedStyle(el).animationName);
          expect(animation).toContain('hytMenuGrow');
          if (i === 0) {
            await page.screenshot({ path: testInfo.outputPath('filter-menu-open.png') });
          }
          await page.keyboard.press('Escape');
          await expect(trigger).toHaveAttribute('aria-expanded', 'false');
        }
      });
    }
  }
}

test('large provider menu animates the panel without animating every option', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/pages/courses.html');
  await page.waitForFunction(() => (document.querySelector<HTMLSelectElement>('#filter-provider')?.options.length ?? 0) > 200);
  await openRailIfFolded(page);
  const select = page.locator('#filter-provider');
  const trigger = page.locator('#filter-provider-trigger');
  const panel = page.locator(`#${await trigger.getAttribute('aria-controls')}`);
  await trigger.click();
  const rows = panel.getByRole('option');
  await expect(rows).toHaveCount(await select.locator('option').count());
  expect(await panel.evaluate(el => getComputedStyle(el).animationName)).toContain('hytMenuGrow');
  expect(await rows.nth(1).evaluate(el => getComputedStyle(el).animationName)).toBe('none');
  const provider = await rows.nth(1).getAttribute('data-value');
  await rows.nth(1).click();
  await expect(select).toHaveValue(provider!);
  await expect(trigger).toBeFocused();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await trigger.press('Enter');
  await expect(panel).toBeVisible();
  expect(await panel.evaluate(el => getComputedStyle(el).animationName)).toBe('none');
});
