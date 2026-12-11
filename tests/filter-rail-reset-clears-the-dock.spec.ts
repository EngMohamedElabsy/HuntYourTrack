import { test, expect, Page } from '@playwright/test';

/* The rail's Reset sticks to the foot of the open panel so it stays reachable while the facet list
   scrolls. On a phone the dock is fixed over the same part of the screen, so a footer pinned to the
   window edge disappears underneath it. The offset must come from the dock's measured height, not
   from a number in the stylesheet: the dock is 56px with the public tiles and taller once a
   signed-in account adds destinations.

   Measured, not asserted: the footer's bottom edge against the dock's top edge, in pixels, at both
   phone widths. */

const measure = (page: Page) => page.evaluate(() => {
  const dock = document.getElementById('hyt-dock');
  const reset = document.querySelector('.hyt-filter-reset-btn');
  const d = dock ? dock.getBoundingClientRect() : null;
  const r = reset ? reset.getBoundingClientRect() : null;
  const root = getComputedStyle(document.documentElement);
  return {
    dockTop: d ? Math.round(d.top) : null,
    dockH: d ? Math.round(d.height) : 0,
    resetBottom: r ? Math.round(r.bottom) : null,
    resetVisible: !!r && r.height > 0,
    gap: (d && r) ? Math.round(d.top - r.bottom) : null,
    publishedH: root.getPropertyValue('--hyt-dock-h').trim(),
    publishedInset: root.getPropertyValue('--hyt-dock-inset').trim(),
  };
});

for (const [w, h] of [[375, 812], [390, 844]]) {
  test(`the rail's Reset clears the dock at ${w}x${h}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto('/pages/courses.html');
    await page.waitForTimeout(2500);

    const fold = page.locator('.hyt-filter-toggle, .hyt-filters-toggle').first();
    if (await fold.isVisible().catch(() => false)) {
      await fold.click({ force: true });
      await page.waitForTimeout(400);
    }
    await page.selectOption('#filter-discipline', { index: 1 });
    await page.waitForTimeout(600);

    const m = await measure(page);
    // eslint-disable-next-line no-console
    console.log(`RESET-DOCK ${w}x${h} ${JSON.stringify(m)}`);

    expect(m.dockH, 'the dock is drawn at phone width').toBeGreaterThan(0);
    expect(m.resetVisible, 'Reset is offered once a filter is on').toBe(true);
    expect(m.gap, `the footer must clear the dock, not sit under it: ${JSON.stringify(m)}`).toBeGreaterThanOrEqual(8);
    expect(m.gap, `and it must not float far above it: ${JSON.stringify(m)}`).toBeLessThanOrEqual(48);
    // the number the stylesheet uses is the dock's own, measured here
    expect(m.publishedH, 'the dock publishes its measured height').toBe(m.dockH + 'px');

    await ctx.close();
  });
}
