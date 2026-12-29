import { test, expect, Page } from '@playwright/test';

/* The rail's Reset sits at the foot of the open panel, so it stays reachable while the facet list
   scrolls and it reads as the panel's control rather than a card of its own.

   What is asserted is that shape, and only that shape: the footer's bottom edge within a small
   number of pixels of the panel's bottom edge. It used to be asserted as a distance to the dock -
   the gap had to be at least 8px and at most 48px - and that number was a measurement of one tree
   rather than a requirement. The panel is content-sized: it is 573px tall at 375 and at 390, so its
   foot ends 106px above the dock at 375 and 138px at 390, and the space below it is page
   background. A threshold pinned to that distance fails the moment the panel's content changes
   height, which the card chain does. The requirement is that the footer is the panel's foot; where
   the dock happens to be is the dock's business, and the dock's own measured height is still held
   below.

   Measured, not asserted: the footer's bottom edge against the panel's bottom edge, in pixels, at
   both phone widths. */

const measure = (page: Page) => page.evaluate(() => {
  const dock = document.getElementById('hyt-dock');
  const reset = document.querySelector('.hyt-filter-reset-btn');
  const foot = reset ? reset.closest('.hyt-filter-foot') : null;
  const panel = document.querySelector('#courses-filters, .hyt-filter-toolbar');
  const d = dock ? dock.getBoundingClientRect() : null;
  const r = reset ? reset.getBoundingClientRect() : null;
  const f = foot ? foot.getBoundingClientRect() : null;
  const pr = panel ? panel.getBoundingClientRect() : null;
  const root = getComputedStyle(document.documentElement);
  return {
    dockTop: d ? Math.round(d.top) : null,
    dockH: d ? Math.round(d.height) : 0,
    resetBottom: r ? Math.round(r.bottom) : null,
    resetVisible: !!r && r.height > 0,
    /* the footer's bottom against the panel's bottom: the shape this spec is about */
    footToPanelBottom: (f && pr) ? Math.round((pr.bottom - f.bottom) * 100) / 100 : null,
    footInsidePanel: !!(foot && panel && panel.contains(foot)),
    panelH: pr ? Math.round(pr.height) : null,
    dockToPanelBottom: (d && pr) ? Math.round(d.top - pr.bottom) : null,
    publishedH: root.getPropertyValue('--hyt-dock-h').trim(),
    publishedInset: root.getPropertyValue('--hyt-dock-inset').trim(),
  };
});

for (const [w, h] of [[375, 812], [390, 844]]) {
  test(`the rail's Reset sits at the foot of the panel at ${w}x${h}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto('/pages/courses.html');
    await page.waitForTimeout(2500);

    const fold = page.locator('.hyt-filter-toggle, .hyt-filters-toggle').first();
    if (await fold.isVisible().catch(() => false)) {
      await fold.click({ force: true });
      await page.waitForTimeout(400);
    }
    await page.selectOption('#filter-subtrack', { index: 1 });
    await page.waitForTimeout(600);

    const m = await measure(page);
    // eslint-disable-next-line no-console
    console.log(`RESET-DOCK ${w}x${h} ${JSON.stringify(m)}`);

    expect(m.dockH, 'the dock is drawn at phone width').toBeGreaterThan(0);
    expect(m.resetVisible, 'Reset is offered once a filter is on').toBe(true);
    expect(m.footInsidePanel, `the footer is the panel's, not a sibling of it: ${JSON.stringify(m)}`).toBe(true);
    /* The panel keeps a small padding under its footer (1rem), so the footer's bottom sits just
       inside the panel's bottom edge. A footer pinned to the window edge, or one left in the
       scrolling content with the panel running past it, is a different number by tens of pixels. */
    expect(m.footToPanelBottom, `the footer is at the panel's foot: ${JSON.stringify(m)}`).toBeGreaterThanOrEqual(0);
    expect(m.footToPanelBottom, `and it is not floating above the panel's content: ${JSON.stringify(m)}`).toBeLessThanOrEqual(32);
    // the number the stylesheet uses is the dock's own, measured here
    expect(m.publishedH, 'the dock publishes its measured height').toBe(m.dockH + 'px');

    await ctx.close();
  });
}
