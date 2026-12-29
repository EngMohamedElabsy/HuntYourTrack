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

const headState = (page: Page) => page.evaluate(async () => {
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
    /* The snapshot caveat the page now sets after the published sentence on the head's title. Its
       day is read from the shipped counts.json at render time, so it is read from that same file
       here: a hardcoded day would turn this guard into a date test that rots on the next harvest. */
    caveat: await (async () => {
      try {
        const r = await fetch('../data/counts.json');
        if (!r.ok) return '';
        const c = await r.json();
        const d = c && c.generated;
        if (!d) return '';
        return 'Snapshot, '
          + new Date(d + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
          + '. A row means the course was found, not that it is open.';
      } catch (e) { return ''; }
    })(),
    /* The head draws the numbers the page published and keeps the prose in its title, so the two
       halves of the same fact are read separately: the figures are what a reader sees, the title is
       the sentence behind them. */
    titleText: count ? (count.getAttribute('title') || '') : '',
    figureValues: count
      ? Array.prototype.map.call(count.querySelectorAll('.hyt-count-fig-value'), (el: Element) => (el.textContent || '').trim())
      : [],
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
  /* The head is the only place the number is drawn, and it draws figures: wait for the first one
     rather than for a sentence the page no longer writes. */
  await page.waitForFunction(
    () => !!document.querySelector('.hyt-filter-head-count .hyt-count-fig-value'),
    null,
    { timeout: 30000 },
  );
  await page.waitForTimeout(600);
};

const openRail = async (page: Page) => {
  const fold = page.locator('.hyt-filter-toggle, .hyt-filters-toggle').first();
  /* Press only when the button says the rail is shut: the rail opens on load at 1100 and above now, which is the filter default he asked for, so a
     press here closed it and this step then waited for an open the press had taken away. */
  if (await fold.count() && await fold.isVisible().catch(() => false) && (await fold.getAttribute('aria-expanded')) !== 'true') {
    await fold.click({ force: true });
    await page.waitForTimeout(400);
  }
};

/* The caveat is painted after the count event, from one read of counts.json, so the head's title
   carries it a moment after the first figure lands. */
const waitForCaveat = async (page: Page) => {
  await page.waitForFunction(() => {
    const el = document.querySelector('.hyt-filter-head-count');
    return !el || (el.getAttribute('title') || '').includes('Snapshot, ');
  }, null, { timeout: 15000 });
};

/* The head's title is the sentence the catalogue published with the snapshot caveat after it: the
   number a phone meets first carries what a row means, and the sentence before the caveat is still
   the one the page published, so a stale number still fails here. */
const expectHeadTitle = (state: { published: string; caveat: string; titleText: string }, why: string) => {
  expect(state.caveat, `${why}: the caveat comes from the shipped counts.json`)
    .toMatch(/^Snapshot, .+\. A row means the course was found, not that it is open\.$/);
  expect(state.titleText, `${why}: the published sentence first, then the caveat`)
    .toBe(state.published + ' ' + state.caveat);
};

test('on a phone the open panel head carries the published count, and nothing covers it', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openCourses(page);
  await openRail(page);
  await waitForCaveat(page);

  const before = await headState(page);
  expect(before.headInPanel, 'the head is built inside the panel it belongs to').toBe(true);
  expect(before.headIsFirstChild, 'and it sits at the top of the panel').toBe(true);
  expect(before.labelText, 'the label is the word Filters').toBe('Filters');

  await page.selectOption('#filter-subtrack', { index: 1 });
  await page.waitForTimeout(800);

  const after = await headState(page);
  expect(after.headShown, 'open, the head is on screen').toBe(true);
  expectHeadTitle(after, 'the head keeps the sentence the catalogue published behind its figures');
  expect(after.figureValues.length, 'and it draws the numbers themselves').toBeGreaterThan(0);
  expect(after.figureValues.join(' '), 'which are numbers, not words').toMatch(/\d/);
  expect(after.figureValues.join(' '), 'the filter changed the number the head shows').not.toBe(before.figureValues.join(' '));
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
  await waitForCaveat(page);

  const load = await headState(page);
  expectHeadTitle(load, 'before any filter the head already carries the sentence behind the first paint');
  expect(load.figureValues.length, 'and the figures it draws').toBeGreaterThan(0);

  await page.selectOption('#filter-subtrack', { index: 1 });
  await page.waitForTimeout(800);
  const one = await headState(page);
  expectHeadTitle(one, 'the first filter lands in the head');
  expect(one.figureValues.join(' '), 'and the figures change with it').not.toBe(load.figureValues.join(' '));

  await page.selectOption('#filter-subtrack', { index: 2 });
  await page.waitForTimeout(800);
  const two = await headState(page);
  expectHeadTitle(two, 'the second filter lands in the head too');
  expect(two.figureValues.join(' '), 'and the list changed again').not.toBe(one.figureValues.join(' '));
});

/* Above 1100 the panel is the right-hand column and the button above it names it, so the head is
   not drawn there at all (filter-rail.css): a second "FILTERS" one row under the button is the same
   word twice, and the head's count is already hidden at that width. What still has to be true is
   that the panel opens from its button, that the number the reader is owed is the one the page
   published, and that nothing at desktop width covers it. */
test('at 1440 the button names the panel, the page still publishes its count, and no dock covers it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openCourses(page);
  await openRail(page);

  const wide = await headState(page);
  expect(wide.headShown, 'the head is not drawn at desktop width - the button is the label').toBe(false);
  expect(wide.published, 'the count is still published for the page to read').toMatch(/^[\d,]+ courses/);
  expect(wide.dockBox, 'there is no dock at desktop width to cover it').toBeNull();

  const button = page.locator('.hyt-filters-toggle').first();
  await expect(button, 'the button that opened the panel says it is open').toHaveAttribute('aria-expanded', 'true');
  await expect(button, 'and it names the thing it opened').toContainText('Filters');
  const rail = page.locator('main.explore-shell > .hyt-filter-toolbar');
  await expect(rail, 'the panel is on the page').toBeVisible();
  const box = await rail.boundingBox();
  expect(box!.y, `the open panel starts on screen: ${JSON.stringify(box)}`).toBeGreaterThanOrEqual(0);
});

test('the count line above the list is gone at both widths', async ({ page }) => {
  for (const [w, h] of [[375, 812], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: h });
    await openCourses(page);
    await expect(page.locator('#courses-results-count'), `no #courses-results-count at ${w}`).toHaveCount(0);
    const state = await headState(page);
    expect(state.oldLine, `and no element with that id anywhere at ${w}`).toBe(false);
    expect(state.published, 'while the count itself is still published for the page to read').toMatch(/^[\d,]+ courses/);
  }
});
