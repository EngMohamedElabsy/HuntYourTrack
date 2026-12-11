import { test, expect, Page } from '@playwright/test';

/* The dock is fixed over the bottom of the phone viewport, and the courses count line is the
   answer to whatever just changed the list. It must not sit behind the dock on any of the three
   ways that answer arrives: the first paint, a filter, a search. At desktop width there is no
   dock, so nothing may move at all. */

type Reading = {
  dock: number;
  line: { top: number; bottom: number } | null;
  overlap: number;
  scrollY: number;
};

const read = (page: Page): Promise<Reading> => page.evaluate(() => {
  const dock = document.getElementById('hyt-dock');
  const line = document.getElementById('courses-results-count');
  const d = dock ? dock.getBoundingClientRect() : null;
  const r = line ? line.getBoundingClientRect() : null;
  return {
    dock: d ? Math.round(d.height) : 0,
    line: r ? { top: Math.round(r.top), bottom: Math.round(r.bottom) } : null,
    overlap: (d && r && d.height > 0)
      ? Math.round(Math.min(r.bottom, d.bottom) - Math.max(r.top, d.top))
      : 0,
    scrollY: Math.round(window.scrollY),
  };
});

/* The fold exists at phone width and is display:none above 768, so it is clicked only when it is
   visible. The facet it hides is what the filter step below drives. */
const openRail = async (page: Page) => {
  const fold = page.locator('.hyt-filter-toggle, .hyt-filters-toggle').first();
  if (await fold.count() && await fold.isVisible().catch(() => false)) {
    await fold.click({ force: true });
    await page.waitForTimeout(400);
  }
};

const openCourses = async (page: Page) => {
  await page.goto('/pages/courses.html');
  await page.waitForFunction(() => {
    const el = document.getElementById('courses-results-count');
    return !!el && /Showing\s+\d/.test(el.textContent || '');
  }, null, { timeout: 25000 });
  await page.waitForTimeout(400);
};

for (const [w, h] of [[375, 812], [390, 844]]) {
  test(`the count line is clear of the dock on load, on a filter and on a search at ${w}x${h}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    await openCourses(page);

    const loaded = await read(page);
    expect(loaded.dock, 'the dock is drawn at phone width').toBeGreaterThan(0);
    expect(loaded.line, 'the count line is on the page').not.toBeNull();
    expect(loaded.overlap, `first paint: ${JSON.stringify(loaded)}`).toBeLessThanOrEqual(0);
    expect(loaded.line!.top, `first paint line top: ${JSON.stringify(loaded)}`).toBeGreaterThanOrEqual(0);

    await openRail(page);
    await page.selectOption('#filter-discipline', { index: 1 });
    await page.waitForTimeout(600);
    const filtered = await read(page);
    expect(filtered.overlap, `after a filter: ${JSON.stringify(filtered)}`).toBeLessThanOrEqual(0);
    expect(filtered.line!.top, `after a filter line top: ${JSON.stringify(filtered)}`).toBeGreaterThanOrEqual(0);

    await page.fill('#courses-q', 'python');
    await page.waitForTimeout(900);
    const searched = await read(page);
    expect(searched.overlap, `after a search: ${JSON.stringify(searched)}`).toBeLessThanOrEqual(0);
    expect(searched.line!.top, `after a search line top: ${JSON.stringify(searched)}`).toBeGreaterThanOrEqual(0);

    await ctx.close();
  });
}

test('desktop: no dock is drawn and the count line does not move', async ({ page, viewport }) => {
  test.skip(!viewport || viewport.width < 1000, 'desktop width only');
  await openCourses(page);
  const before = await read(page);
  expect(before.dock, 'no dock at desktop width').toBe(0);
  expect(before.scrollY).toBe(0);

  await page.fill('#courses-q', 'python');
  await page.waitForTimeout(900);
  const after = await read(page);
  expect(after.dock).toBe(0);
  expect(after.scrollY, 'desktop never scrolls itself').toBe(0);
  expect(after.line!.top, 'the count line stays where it was').toBe(before.line!.top);
});
