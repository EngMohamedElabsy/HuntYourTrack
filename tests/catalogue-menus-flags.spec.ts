import { test, expect, Page } from '@playwright/test';

/* The catalogue's filter menus are not native selects any more: each one is a button and a panel,
   so a menu can carry a mark and open with a transition. The region menu is the one that carries
   flags, and it must carry them on every catalogue page that has a region facet.

   ?hyt-flags=svg and ?hyt-flags=emoji force the two paint paths, so both are checked on one
   machine instead of depending on which fonts this browser has. */

const PAGES = [
  { path: '/pages/courses.html', region: true },
  { path: '/pages/jobs.html', region: true },
  { path: '/pages/providers.html', region: true },
  { path: '/pages/internships.html', region: true },
];

/* The fold exists at phone width and is display:none above 768, so a click on it is only a click
   when it is visible. Clicking it unconditionally is what made this spec pass in one project and
   die at "Element is not visible" in the other. */
const openRail = async (page: Page) => {
  const fold = page.locator('.hyt-filter-toggle, .hyt-filters-toggle').first();
  if (await fold.count() && await fold.isVisible().catch(() => false)) {
    await fold.click({ force: true });
    await page.waitForTimeout(500);
  }
};

for (const p of PAGES) {
  test(`the filter menus are menus, not native selects, on ${p.path}`, async ({ page }) => {
    await page.goto(p.path);
    await page.waitForTimeout(2500);
    await openRail(page);

    const selects = await page.locator('select[data-hyt-menu]').count();
    expect(selects, 'the page marks its filter selects for the menu primitive').toBeGreaterThan(0);
    const triggers = await page.locator('.hyt-menu-trigger').count();
    expect(triggers, 'every marked select is replaced by a menu trigger').toBe(selects);
  });
}

for (const mode of ['svg', 'emoji']) {
  test(`the region menu carries a flag on every country row (${mode} path)`, async ({ page }) => {
    await page.goto(`/pages/courses.html?hyt-flags=${mode}`);
    await page.waitForTimeout(3000);
    await openRail(page);

    const trigger = page.locator('.hyt-menu-trigger').filter({ hasText: /Region/i }).first();
    await expect(trigger, 'the region facet is a menu trigger').toHaveCount(1);
    /* The open rail is taller than a phone, so its last facets sit under the dock until the page
       is scrolled. Scroll the facet to the middle of the window first, which is what a person
       does, then click it where it actually is: a forced click at an uncovered coordinate lands
       on whatever covers it. */
    await trigger.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(250);
    await trigger.click();
    await page.waitForTimeout(500);

    const panelId = await trigger.getAttribute('aria-controls');
    const panel = panelId ? page.locator('#' + panelId) : page.locator('.hyt-menu-panel').locator('visible=true').first();
    await expect(panel, 'the region menu opens its own panel').toBeVisible();

    const selector = mode === 'svg' ? '.hyt-menu-item-mark svg.hyt-flag' : '.hyt-menu-item-mark .hyt-flag-emoji';
    const marks = await panel.locator(selector).count();
    expect(marks, `country rows carry a flag mark on the ${mode} path`).toBeGreaterThan(20);

    // a bucket is not a country: those rows carry a glyph or a dash, never a flag
    const items = await panel.locator('.hyt-menu-item').count();
    const marksTotal = await panel.locator('.hyt-menu-item-mark').count();
    expect(marksTotal, 'every row carries some mark').toBe(items);
    expect(marks, 'the flag is not handed to rows that are not countries').toBeLessThan(items);
  });
}
