import { test, expect, Page } from '@playwright/test';

/* The admin console's catalog table, measured in a browser at 1280.
 *
 * The table holds 33,087 rows on this build. It used to show them twenty-five at a time behind
 * first/previous/next/last; the owner asked for the whole table in one scroll with no page
 * buttons, so the rows are painted as a window over the list and the scroll position is the
 * state. What a reader would notice if it broke is measured here rather than read off the
 * source: the window moves as the box scrolls and the DOM row count stays flat while it does,
 * a filter narrows the count and starts again at the top, and the zoom is still the level they
 * chose after a reload - and at its smallest level the rows are smaller, not cut off.
 */

const CONSOLE = '/pages/admin.html?table=items#catalog';
const RANGE = /^Rows ([\d,]+)–([\d,]+) on screen of ([\d,]+) in this table/;

const rows = (page: Page) => page.locator('#hyt-cat-view-panel .hyt-cat-view-table tbody tr:not(.hyt-cat-view-spacer)');

const rangeOf = async (page: Page) => {
  const text = (await page.locator('#hyt-cat-view-range').innerText()).trim();
  const m = RANGE.exec(text);
  expect(m, 'the bar does not print a window like "Rows 1–24 on screen of 33,087 in this table": ' + text).not.toBeNull();
  const n = (s: string) => Number(s.replace(/,/g, ''));
  return { text, from: n(m![1]), to: n(m![2]), total: n(m![3]) };
};

const openConsole = async (page: Page) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto(CONSOLE);
  /* the catalogue arrives in slices, so the first rows are what says it is ready */
  await expect(page.locator('#hyt-cat-view-range')).toContainText('on screen of', { timeout: 60000 });
  await expect(rows(page).first()).toBeVisible({ timeout: 60000 });
};

/* The box is scrolled the way a reader scrolls it: the scroll position of the box itself, then
   the range line is waited on, because that line is what the window reports about itself. */
const scrollTo = async (page: Page, fraction: number, after: number) => {
  await page.locator('#hyt-cat-view-scroll').evaluate((el, f) => {
    el.scrollTop = (el.scrollHeight - el.clientHeight) * f;
  }, fraction);
  /* wait for the window to move past the row it was on, not merely for it to be somewhere: the
     line still says the old window until the box has painted the new one, and a check that only
     asks "is it past row 1" passes on the stale line at every position after the first */
  await expect
    .poll(async () => (await rangeOf(page)).from, { timeout: 15000 })
    .toBeGreaterThan(after);
  return rangeOf(page);
};

test('the window moves as the box scrolls, and the rows in the DOM stay flat', async ({ page }) => {
  await openConsole(page);

  const first = await rangeOf(page);
  expect(first.from, 'the table does not open on row 1').toBe(1);
  expect(first.total, 'the table holds no rows, so nothing here is proved').toBeGreaterThan(1000);
  /* These counts are read once, and that is right here: the box paints each window from the list
     it already holds (admin-catalogue-views.js paints rows from the loaded rows on scroll), so no
     fetch or transition can change how many rows are in the DOM after the paint. The scroll above
     polls the range line, which the same paint writes. */
  const paintedAtTop = await rows(page).count();
  expect(paintedAtTop, 'the first paint draws the whole list instead of a window: ' + paintedAtTop)
    .toBeLessThan(80);
  const firstTitle = await rows(page).first().innerText();

  /* two very different positions in the middle of the list, not the top and the bottom: an
     implementation that paints nothing at all would also look flat at the ends */
  const mid = await scrollTo(page, 0.4, first.to);
  const paintedMid = await rows(page).count();
  expect(mid.from, 'scrolling did not move the window').toBeGreaterThan(first.to);
  expect(await rows(page).first().innerText(), 'scrolling drew the same rows again').not.toBe(firstTitle);

  const later = await scrollTo(page, 0.75, mid.from);
  const paintedLater = await rows(page).count();
  expect(later.from, 'scrolling further did not move the window further').toBeGreaterThan(mid.from);

  /* the claim this test exists for: the DOM holds a window, not the list, and it holds the same
     size of window at every position */
  for (const [where, count] of [['40%', paintedMid], ['75%', paintedLater]] as const) {
    expect(count, 'the rows in the DOM at ' + where + ' are not a window: ' + count)
      .toBeLessThan(80);
    expect(Math.abs(count - paintedAtTop), 'the painted window changed size between positions: '
      + paintedAtTop + ' at the top, ' + count + ' at ' + where).toBeLessThanOrEqual(6);
  }
  expect(later.total, 'the list changed length while scrolling, so the counts above are not comparable')
    .toBe(first.total);

  /* there is no pager left to press */
  expect(await page.locator('#hyt-cat-view-panel [data-page]').count(), 'the pager is still in the panel').toBe(0);
  expect(await page.locator('#hyt-cat-view-size').count(), 'the page-size select is still there').toBe(0);
  expect(await page.locator('#hyt-cat-view-jump').count(), 'the go-to-page field is still there').toBe(0);
});

test('a filter narrows the count and starts again at the top', async ({ page }) => {
  await openConsole(page);
  const all = await rangeOf(page);

  /* somewhere in the middle first, so "back to the top" is something that had to happen */
  const mid = await scrollTo(page, 0.5, all.to);
  expect(mid.from, 'the box did not scroll, so this proves nothing').toBeGreaterThan(1);

  await page.locator('[data-search]').fill('python');
  await expect(page.locator('#hyt-cat-view-range')).not.toHaveText(mid.text);
  const filtered = await rangeOf(page);
  expect(filtered.from, 'a filter did not put the table back at the top').toBe(1);
  expect(filtered.total, 'the filter did not narrow the total').toBeLessThan(all.total);
  expect(filtered.total, 'the filter matched nothing, so this proves nothing').toBeGreaterThan(0);
  /* and every row on screen matches */
  const titles = await rows(page).allInnerTexts();
  expect(titles.length, 'the filtered table drew no rows').toBeGreaterThan(0);
  for (const title of titles) expect(title.toLowerCase()).toContain('python');

  /* one control clears them all, and the table comes back to the whole pool */
  await page.locator('[data-clear]').click();
  const cleared = await rangeOf(page);
  expect(cleared.total, 'Clear filters did not restore the table').toBe(all.total);
  expect(cleared.from).toBe(1);
  await expect(page.locator('[data-search]')).toHaveValue('');
});

test('zoom persists across a reload, and its smallest level does not clip a row', async ({ page }) => {
  await openConsole(page);

  const rowBox = async () => (await rows(page).first().boundingBox())!;
  const rowFont = async () => page.locator('#hyt-cat-view-panel .hyt-cat-view-table tbody tr td').first()
    .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const heightAt = async (level: string) => {
    await page.locator(`.hyt-zoom-btn[data-zoom="${level}"]`).click();
    await expect(page.locator('#hyt-cat-view-scroll')).toHaveAttribute('data-zoom', level);
    return { box: await rowBox(), font: await rowFont() };
  };

  const normal = await heightAt('100');
  const small = await heightAt('85');
  expect(small.font, 'the smallest zoom did not make the text smaller').toBeLessThan(normal.font);
  expect(small.box.height, 'the smallest zoom did not make the rows shorter').toBeLessThan(normal.box.height);

  /* nothing is cut off at the smallest level: every cell on the page fits the box it is in */
  const clipped = await page.locator('#hyt-cat-view-panel .hyt-cat-view-table tbody tr td').evaluateAll((cells) =>
    cells.filter((c) => c.scrollHeight > c.clientHeight + 1 || c.scrollWidth > c.clientWidth + 1).length);
  expect(clipped, 'cells are clipped at the smallest zoom').toBe(0);

  /* the choice survives a reload, and it is in the address */
  await expect(page).toHaveURL(/zoom=85/);
  await page.reload();
  await expect(page.locator('#hyt-cat-view-scroll')).toHaveAttribute('data-zoom', '85', { timeout: 60000 });
  await expect(page.locator('.hyt-zoom-btn[data-zoom="85"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#hyt-cat-view-range')).toContainText('on screen of', { timeout: 60000 });
  expect((await rowBox()).height, 'the reloaded table is not at the zoom that was chosen').toBeLessThan(normal.box.height);
});

/* A link that names a table opens that table, whatever order the module's own list is in.
 *
 * The console answers to two words for the same table: its bar's ?view=, and the older ?table=
 * that links made before the console was rebuilt still carry. That mapping lives in the module
 * (TABLE_ALIAS). It is asserted here by name rather than by position, because the fault it guards
 * against is exactly a word that misses the map and lands on VIEWS[0] - the table that happens to
 * be first - which is how ?table=items reached the courses table before anything named it. */
test('a link that names a table opens that table', async ({ page }) => {
  const named = [['items', 'courses'], ['courses', 'courses'], ['providers', 'providers']] as const;
  for (const [word, view] of named) {
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto('/pages/admin.html?table=' + word + '#catalog');
    /* The panel names the table it is showing through the tab that labels it: show() writes
       aria-labelledby from the view it actually settled on, so a word that missed the map reads
       here as another table's name. (aria-selected alone is not enough: the tab the page opens on
       keeps it, so a later switch to the wrong table would not clear it.) */
    await expect(page.locator('#hyt-cat-view-panel'),
      '?table=' + word + ' did not open the ' + view + ' table')
      .toHaveAttribute('aria-labelledby', 'hyt-cat-view-' + view, { timeout: 60000 });
  }
});

test('a linked view opens on the filters and zoom it names', async ({ page }) => {
  await openConsole(page);
  await page.locator('[data-search]').fill('data');
  await page.locator('.hyt-zoom-btn[data-zoom="115"]').click();
  await expect(page).toHaveURL(/q=data/);
  const linked = await rangeOf(page);

  await page.reload();
  await expect(page.locator('[data-search]')).toHaveValue('data', { timeout: 45000 });
  await expect(page.locator('#hyt-cat-view-scroll')).toHaveAttribute('data-zoom', '115', { timeout: 45000 });
  await expect(page.locator('#hyt-cat-view-range')).toContainText('on screen of', { timeout: 60000 });
  const reopened = await rangeOf(page);
  expect(reopened.total, 'the reloaded view is not the list that was linked').toBe(linked.total);
});
