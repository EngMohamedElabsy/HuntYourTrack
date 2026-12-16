import { test, expect } from '@playwright/test';

const CATALOGUES = [
  '/pages/courses.html',
  '/pages/internships.html',
  '/pages/jobs.html',
  '/pages/providers.html',
];
const WIDTHS = [1280, 1440, 1920];

for (const path of CATALOGUES) {
  test(`filter rail has no horizontal overflow on ${path} at desktop widths`, async ({ page }) => {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      const rail = page.locator('main.explore-shell > .hyt-filter-toolbar');
      await expect(rail).toBeVisible();
      /* The rail can carry a row that is deliberately hidden (a filter whose visible face is the chip
       row above the grid), so the wait asks for the first trigger that is actually on screen rather
       than the first in the document. */
      await expect(page.locator('.hyt-menu-trigger:visible').first()).toBeVisible({ timeout: 20000 });

      const measurement = await rail.evaluate((el) => ({
        clientWidth: el.clientWidth,
        scrollWidth: el.scrollWidth,
        overflowX: getComputedStyle(el).overflowX,
        flexWrap: getComputedStyle(el).flexWrap,
      }));
      console.log(`${path} ${width}px: rail clientWidth=${measurement.clientWidth}, scrollWidth=${measurement.scrollWidth}, overflowX=${measurement.overflowX}, flexWrap=${measurement.flexWrap}`);
      expect(measurement.scrollWidth, `${path} at ${width}px: ${JSON.stringify(measurement)}`)
        .toBeLessThanOrEqual(measurement.clientWidth);
      expect(measurement.flexWrap, `${path} at ${width}px: desktop rail must stay one column`)
        .toBe('nowrap');
      expect(measurement.overflowX, `${path} at ${width}px`)
        .toBe('hidden');
    }
  });
}

