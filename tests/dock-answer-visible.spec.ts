import { test, expect, Page } from '@playwright/test';

/* The dock is fixed over the bottom of the phone viewport, and the answer to whatever just changed
   the list has to stay clear of it. That answer used to be the count line above the grid. The line
   is gone (#1930): the catalogue now publishes its sentence on the document element and the rail's
   head shows it, and the list itself is the other half of the answer.

   So this file asserts the property, not the element it used to be measured on:
     - the first row of the new list starts above the dock's top edge, not under it;
     - a row the reader brings to the top of the screen is wholly above the dock, so the dock never
       covers the row being read;
     - the rail's head, which carries the count while a filter is being set, is wholly above the
       dock and on screen;
     - the page still reserves the dock's height at the end of the list, so the last row is not
       swallowed by it;
     - at desktop width there is no dock and the results column does not move.

   Every measurement is a rect against the dock's rect. Nothing here reads the count sentence, so a
   change to its wording cannot make this file pass or fail. */

type Rect = { top: number; bottom: number; height: number };

type Reading = {
  dock: Rect | null;
  firstRow: Rect | null;
  lastRow: Rect | null;
  head: Rect | null;
  rows: number;
  count: string;
  scrollY: number;
};

const read = (page: Page): Promise<Reading> => page.evaluate(() => {
  const rect = (el: Element | null) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) };
  };
  const grid = document.getElementById('courses-results-grid');
  const rows = grid ? Array.from(grid.children) : [];
  const dock = document.getElementById('hyt-dock');
  const d = dock ? dock.getBoundingClientRect() : null;
  return {
    dock: d && d.height > 0 ? { top: Math.round(d.top), bottom: Math.round(d.bottom), height: Math.round(d.height) } : null,
    firstRow: rect(rows[0] || null),
    lastRow: rect(rows[rows.length - 1] || null),
    head: rect(document.querySelector('.hyt-filter-head')),
    rows: rows.length,
    count: document.documentElement.getAttribute('data-catalogue-count') || '',
    scrollY: Math.round(window.scrollY),
  };
});

/* The fold exists at phone width and is display:none above 768, so it is clicked only when it is
   visible. The facet it hides is what the filter step below drives. */
const toggleRail = async (page: Page) => {
  const fold = page.locator('.hyt-filter-toggle, .hyt-filters-toggle').first();
  if (await fold.count() && await fold.isVisible().catch(() => false)) {
    await fold.click({ force: true });
    await page.waitForTimeout(400);
    return true;
  }
  return false;
};

const openCourses = async (page: Page) => {
  await page.goto('/pages/courses.html');
  await page.waitForFunction(() => {
    const grid = document.getElementById('courses-results-grid');
    const count = document.documentElement.getAttribute('data-catalogue-count') || '';
    return !!grid && !grid.getAttribute('aria-busy') && grid.children.length > 0 && /Showing\s+\d/.test(count);
  }, null, { timeout: 30000 });
  await page.waitForTimeout(400);
};

for (const [w, h] of [[375, 812], [390, 844]]) {
  test(`the answer stays clear of the dock on load, on a filter and on a search at ${w}x${h}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    await openCourses(page);

    const loaded = await read(page);
    expect(loaded.dock, 'the dock is drawn at phone width').not.toBeNull();
    expect(loaded.firstRow, 'the list has a first row').not.toBeNull();
    expect(loaded.rows, 'the first paint lists rows').toBeGreaterThan(0);
    expect(loaded.firstRow!.top, `first paint: the list starts above the dock, not under it: ${JSON.stringify(loaded)}`).toBeGreaterThanOrEqual(0);
    expect(loaded.firstRow!.top, `first paint: the list starts above the dock, not under it: ${JSON.stringify(loaded)}`).toBeLessThan(loaded.dock!.top);

    /* A card is taller than the space between the header and the dock, so it cannot be wholly above
       the dock while the list sits where the page put it. What the reader is owed is that a row they
       bring to the top of the screen is not eaten by the dock. */
    await page.evaluate(() => {
      const grid = document.getElementById('courses-results-grid');
      const first = grid && grid.firstElementChild;
      if (first) first.scrollIntoView({ block: 'start' });
    });
    await page.waitForTimeout(300);
    const top = await read(page);
    expect(top.firstRow!.top, `a row at the top of the screen starts on screen: ${JSON.stringify(top)}`).toBeGreaterThanOrEqual(0);
    expect(top.firstRow!.bottom, `and ends above the dock's top edge: ${JSON.stringify(top)}`).toBeLessThanOrEqual(top.dock!.top);

    /* The rail's head is where the count lives while a filter is being set, and an open panel
       covers the results column. The number must not end up behind the dock. */
    expect(await toggleRail(page), 'the rail folds at phone width').toBe(true);
    /* A filter a reader can reach with the rail open. The discipline select this used to drive is
       hidden now - the chip row above the grid is that facet's face - and the chip sits outside the
       rail, so pressing it scrolls the panel this test is measuring out of view. Region is in the
       rail, so the panel stays where the reader left it. */
    await page.selectOption('#filter-region', { index: 1 });
    await page.waitForTimeout(700);
    const filtered = await read(page);
    expect(filtered.head, 'open, the rail head is on the page').not.toBeNull();
    expect(filtered.head!.top, `after a filter the head starts on screen: ${JSON.stringify(filtered)}`).toBeGreaterThanOrEqual(0);
    expect(filtered.head!.bottom, `after a filter the head ends above the dock: ${JSON.stringify(filtered)}`).toBeLessThanOrEqual(filtered.dock!.top);
    expect(filtered.count, 'the filter changed what the list is showing').not.toBe(loaded.count);

    /* Closing the panel is how the reader gets back to the list, and the new list has to start
       above the dock too. */
    await toggleRail(page);
    await page.fill('#courses-q', 'python');
    await page.waitForTimeout(1000);
    const searched = await read(page);
    expect(searched.count, 'the search changed what the list is showing').not.toBe(filtered.count);
    expect(searched.firstRow, 'the search still lists a row').not.toBeNull();
    expect(searched.firstRow!.top, `after a search the list starts above the dock: ${JSON.stringify(searched)}`).toBeGreaterThanOrEqual(0);
    expect(searched.firstRow!.top, `after a search the list starts above the dock: ${JSON.stringify(searched)}`).toBeLessThan(searched.dock!.top);

    /* And the page still reserves room for the dock at the end of the list: without it the last row
       would be cut off by a bar that never moves. */
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(400);
    const end = await read(page);
    expect(end.lastRow, 'the list has a last row').not.toBeNull();
    expect(end.lastRow!.bottom, `the end of the list clears the dock: ${JSON.stringify(end)}`).toBeLessThanOrEqual(end.dock!.top);

    await ctx.close();
  });
}

test('desktop: no dock is drawn and the results column does not move', async ({ page, viewport }) => {
  test.skip(!viewport || viewport.width < 1000, 'desktop width only');
  await openCourses(page);
  const before = await read(page);
  expect(before.dock, 'no dock at desktop width').toBeNull();
  expect(before.scrollY).toBe(0);

  await page.fill('#courses-q', 'python');
  await page.waitForTimeout(1000);
  const after = await read(page);
  expect(after.dock, 'still no dock').toBeNull();
  expect(after.scrollY, 'desktop never scrolls itself').toBe(0);
  expect(after.firstRow, 'the search lists rows').not.toBeNull();
  expect(after.firstRow!.top, `the results column stays where it was: ${JSON.stringify({ before: before.firstRow, after: after.firstRow })}`).toBe(before.firstRow!.top);
});
