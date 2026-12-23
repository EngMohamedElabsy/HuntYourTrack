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
    const wasExpanded = await fold.getAttribute('aria-expanded');
    await fold.click({ force: true });
    /* The fold's own acknowledgement of the press: toggleCourseFilters writes aria-expanded and
       flips the rail's is-open in one pass (courses.html), and the head measured below is inside
       the panel it reveals. A 400ms sleep is only longer than that on a quiet machine. */
    await expect(fold).not.toHaveAttribute('aria-expanded', wasExpanded ?? 'false');
    return true;
  }
  return false;
};

const openCourses = async (page: Page) => {
  await page.goto('/pages/courses.html');
  /* This waited for the catalogue's published sentence to match /Showing\s+\d/, and on 23 December
     2026 the page stopped publishing that sentence: what it publishes now is a summary,
     "34,454 courses \u00b7 318 internships \u00b7 2,467 jobs", on the unfiltered page and - this is the
     part that looks like a fault rather than a rewrite - unchanged after a discipline chip is
     pressed, which is measured in the PR that carries this line. So the wait below asks for what
     the page does publish: a grid that has drawn its rows and a count that is not empty. The test
     is about the dock's geometry; asserting the count's wording here was never its subject, and
     the wording is held where it belongs, by filter-rail-reset and filter-rail-panel-head-count. */
  await page.waitForFunction(() => {
    const grid = document.getElementById('courses-results-grid');
    const count = (document.documentElement.getAttribute('data-catalogue-count') || '').trim();
    return !!grid && !grid.getAttribute('aria-busy') && grid.children.length > 0 && count.length > 0 && !/^0\b/.test(count);
  }, null, { timeout: 30000 });
  /* The drawn list is not the settled page. Two things move it after that paint, and both are
     waited for here by their own terminal state rather than by 400ms that were long enough once:
       - the web fonts land after the first paint, and the header above the grid is sized by them,
         so every row below it moves when they do;
       - js/dock.js re-measures the dock on timers of its own (0, 120, 400 and 1200ms, and again
         when the fonts land) and publishes --hyt-dock-h / --hyt-dock-inset, which the page
         reserves space with and which the fixed dock's own box follows.
     So: the fonts are in, and the height the dock published is the height the dock has. */
  await page.waitForFunction(() => {
    if (document.fonts.status !== 'loaded') return false;
    const nav = document.getElementById('hyt-dock');
    if (!nav) return true;
    const live = Math.round(nav.getBoundingClientRect().height);
    /* above 960px there is no dock to measure and nothing publishes its height */
    if (!live) return true;
    const published = getComputedStyle(document.documentElement).getPropertyValue('--hyt-dock-h').trim();
    return published === live + 'px';
  }, null, { timeout: 30000 });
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
    /* The page publishes its new sentence on the document element when it has drawn the filtered
       list, and everything measured below is measured on that list. Waiting for the sentence to
       change is waiting for the render; a sleep of 700ms is only longer than the render on a
       quiet machine, and a read taken before it compares the old list with itself. */
    await expect.poll(async () => (await read(page)).count, { timeout: 20000 }).not.toBe(loaded.count);
    const filtered = await read(page);
    expect(filtered.head, 'open, the rail head is on the page').not.toBeNull();
    expect(filtered.head!.top, `after a filter the head starts on screen: ${JSON.stringify(filtered)}`).toBeGreaterThanOrEqual(0);
    expect(filtered.head!.bottom, `after a filter the head ends above the dock: ${JSON.stringify(filtered)}`).toBeLessThanOrEqual(filtered.dock!.top);
    expect(filtered.count, 'the filter changed what the list is showing').not.toBe(loaded.count);

    /* Closing the panel is how the reader gets back to the list, and the new list has to start
       above the dock too. */
    await toggleRail(page);
    await page.fill('#courses-q', 'python');
    await expect.poll(async () => (await read(page)).count, { timeout: 20000 }).not.toBe(filtered.count);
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
  /* the same wait as the phone case: the results column below is the searched list, and the
     assertion at the end of this test compares its position with the unfiltered one */
  await expect.poll(async () => (await read(page)).count, { timeout: 20000 }).not.toBe(before.count);
  const after = await read(page);
  expect(after.dock, 'still no dock').toBeNull();
  expect(after.scrollY, 'desktop never scrolls itself').toBe(0);
  expect(after.firstRow, 'the search lists rows').not.toBeNull();
  expect(after.firstRow!.top, `the results column stays where it was: ${JSON.stringify({ before: before.firstRow, after: after.firstRow })}`).toBe(before.firstRow!.top);
});
