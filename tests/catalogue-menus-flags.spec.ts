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
  /* Press only when the button says the rail is shut: the rail opens on load at 1100 and above now, which is the filter default he asked for, so a
     press here closed it and this step then waited for an open the press had taken away. */
  if (await fold.count() && await fold.isVisible().catch(() => false) && (await fold.getAttribute('aria-expanded')) !== 'true') {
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
    await trigger.click({ force: true });
    await page.waitForTimeout(500);

    const panelId = await trigger.getAttribute('aria-controls');
    const panel = panelId ? page.locator('#' + panelId) : page.locator('.hyt-menu-panel').locator('visible=true').first();
    await expect(panel, 'the region menu opens its own panel').toBeVisible();

    /* The fallback path is a sheet of cells, not one image per row: the row carries its cell's
       coordinates and the sheet is a single request made when the menu opens. A country row with
       no cell would draw an empty box, so this asserts the count the data promises rather than a
       floor that 21 of 148 rows could pass. */
    const selector = mode === 'svg' ? '.hyt-menu-item-mark .hyt-flag' : '.hyt-menu-item-mark .hyt-flag-emoji';
    const marks = await panel.locator(selector).count();

    // a bucket is not a country: those rows carry a glyph or a dash, never a flag
    const items = await panel.locator('.hyt-menu-item').count();
    const marksTotal = await panel.locator('.hyt-menu-item-mark').count();
    expect(marksTotal, 'every row carries some mark').toBe(items);
    expect(marks, 'the flag is not handed to rows that are not countries').toBeLessThan(items);

    // every country the facet names has a flag: the count comes from the data, not from a guess
    const values = await panel.locator('.hyt-menu-item').evaluateAll((rows) =>
      rows.map((r) => r.getAttribute('data-value')));
    const data = await (await page.request.get('/data/region-flags.json')).json();
    const countries = values.filter((v) => data[v] && data[v].kind === 'country').length;
    expect(countries, 'the facet names more countries than the old 21-flag sprite covered').toBeGreaterThan(100);
    expect(marks, `every country row carries a flag on the ${mode} path`).toBe(countries);
  });
}
