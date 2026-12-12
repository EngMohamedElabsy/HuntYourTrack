import { test, expect, Page } from '@playwright/test';

/* An open filter panel on a phone covers the results column, and the count that tells you what a
   filter did lives in that column. A filter whose number is out of sight is a control with no
   feedback: you pick a discipline and the page gives you nothing until you close the panel.

   The count used to be a line above the grid and the head mirrored it. The line is gone (#1930):
   the catalogue publishes its sentence on the document element (data-catalogue-count) and
   announces it (hyt:catalogue-count), and the rail's head is now the only place the number is
   shown while a panel is open. So the head must carry that sentence itself, and it must be the
   sentence the page published for the list it is looking at - a head showing a stale number is
   worse than a hidden one. */

const headState = (page: Page) => page.evaluate(() => {
  const head = document.querySelector('.hyt-filter-head');
  const label = document.querySelector('.hyt-filter-head-label');
  const count = document.querySelector('.hyt-filter-head-count');
  const rest = document.getElementById('hyt-filter-rest');
  const dock = document.getElementById('hyt-dock');
  const box = (el: Element | null) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) };
  };
  const shown = (el: Element | null) => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden';
  };
  const d = dock ? dock.getBoundingClientRect() : null;
  return {
    published: document.documentElement.getAttribute('data-catalogue-count') || '',
    headInPanel: !!head && !!rest && rest.contains(head),
    headIsFirstChild: !!(head && rest && rest.firstElementChild === head),
    headBox: box(head),
    headShown: shown(head),
    labelText: label ? (label.textContent || '').trim() : null,
    countText: count ? (count.textContent || '').trim() : null,
    countShown: shown(count),
    dockBox: d && d.height > 0 ? { top: Math.round(d.top), bottom: Math.round(d.bottom) } : null,
    oldLine: !!document.getElementById('courses-results-count'),
  };
});

const openCourses = async (page: Page) => {
  await page.goto('/pages/courses.html');
  await page.waitForFunction(() => /Showing\s+\d/.test(document.documentElement.getAttribute('data-catalogue-count') || ''), null, { timeout: 30000 });
  await page.waitForTimeout(600);
};

const openRail = async (page: Page) => {
  const fold = page.locator('.hyt-filter-toggle, .hyt-filters-toggle').first();
  if (await fold.count() && await fold.isVisible().catch(() => false)) {
    await fold.click({ force: true });
    await page.waitForTimeout(400);
  }
};

test('on a phone the open panel head carries the published count, and nothing covers it', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openCourses(page);
  await openRail(page);

  const before = await headState(page);
  expect(before.headInPanel, 'the head is built inside the panel it belongs to').toBe(true);
  expect(before.headIsFirstChild, 'and it sits at the top of the panel').toBe(true);
  expect(before.labelText, 'the label is the word Filters').toBe('Filters');

  await page.selectOption('#filter-discipline', { index: 1 });
  await page.waitForTimeout(800);

  const after = await headState(page);
  expect(after.headShown, 'open, the head is on screen').toBe(true);
  expect(after.countText, 'the head carries the sentence the catalogue published').toBe(after.published);
  expect(after.countText, 'and that sentence carries a number').toMatch(/Showing\s+\d/);
  expect(after.countText, 'the filter changed the number the head shows').not.toBe(before.published);
  expect(after.countText, 'so the head is not repeating the pre-filter count').not.toBe(before.countText);
  expect(after.headBox!.top, `the head starts on screen: ${JSON.stringify(after.headBox)}`).toBeGreaterThanOrEqual(0);
  expect(after.dockBox, 'the dock is drawn at phone width').not.toBeNull();
  expect(
    after.headBox!.bottom,
    `and the head ends above the dock's top edge, so no bar covers it: head ${JSON.stringify(after.headBox)} dock ${JSON.stringify(after.dockBox)}`,
  ).toBeLessThanOrEqual(after.dockBox!.top);
});

test('the head follows the list it is reporting on, reading after reading', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openCourses(page);
  await openRail(page);

  const load = await headState(page);
  expect(load.countText, 'before any filter the head already carries the first paint count').toBe(load.published);

  await page.selectOption('#filter-discipline', { index: 1 });
  await page.waitForTimeout(800);
  const one = await headState(page);
  expect(one.countText, 'the first filter lands in the head').toBe(one.published);
  expect(one.published, 'and it is a different sentence from the first paint').not.toBe(load.published);

  await page.selectOption('#filter-discipline', { index: 2 });
  await page.waitForTimeout(800);
  const two = await headState(page);
  expect(two.countText, 'the second filter lands in the head too').toBe(two.published);
  expect(two.published, 'and the list changed again').not.toBe(one.published);
});

test('at 1440 the head labels the panel and its count agrees with the page, and no dock covers it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openCourses(page);

  const wide = await headState(page);
  expect(wide.labelText, 'the label is still the word Filters').toBe('Filters');
  expect(wide.headShown, 'the head is on the page at desktop width').toBe(true);
  /* Above 1100 the rail is a column beside the list, so the head does not repeat the count: the
     number stays in the head for anything reading the page, and the reader sees it beside the
     results. The assertion is that the two agree, whichever of them is painted. */
  expect(wide.countText, 'the head still carries the published sentence').toBe(wide.published);
  expect(wide.countShown, 'but at 1100 and up it does not paint it').toBe(false);
  expect(wide.dockBox, 'there is no dock at desktop width to cover it').toBeNull();
  expect(wide.headBox!.top, 'and the head is on screen').toBeGreaterThanOrEqual(0);
});

test('the count line above the list is gone at both widths', async ({ page }) => {
  for (const [w, h] of [[375, 812], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: h });
    await openCourses(page);
    await expect(page.locator('#courses-results-count'), `no #courses-results-count at ${w}`).toHaveCount(0);
    const state = await headState(page);
    expect(state.oldLine, `and no element with that id anywhere at ${w}`).toBe(false);
    expect(state.published, 'while the count itself is still published for the page to read').toMatch(/Showing\s+\d/);
  }
});
