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
      test(`${path} custom filter menus open at ${viewport.label}px in ${theme} theme`, async ({ page }) => {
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
            await page.screenshot({ path: `/downloads/filter-menu-${path.split('/').pop()}-${viewport.label}-${theme}.png` });
          }
          await page.keyboard.press('Escape');
          await expect(trigger).toHaveAttribute('aria-expanded', 'false');
        }
      });
    }
  }
}
