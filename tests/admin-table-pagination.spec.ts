import { test, expect, Page } from '@playwright/test';

/* The admin console's catalog table, measured in a browser at 1280.
 *
 * The table holds 12,573 rows on the shipped build, so the three things a reader would notice
 * if they broke are measured here rather than read off the source: paging moves the range and
 * the rows together, a filter narrows the count and puts the reader back on page one, and the
 * zoom is still the level they chose after a reload - and at its smallest level the rows are
 * smaller, not cut off.
 */

const CONSOLE = '/pages/admin.html?table=items#catalog';
const RANGE = /^(\d[\d,]*)–(\d[\d,]*) of ([\d,]+)$/;

const rows = (page: Page) => page.locator('#hyt-cat-view-panel .hyt-cat-view-table tbody tr');

const rangeOf = async (page: Page) => {
  const text = (await page.locator('#hyt-cat-view-range').innerText()).trim();
  const m = RANGE.exec(text);
  expect(m, 'the pager does not print a range like "1–25 of 12,573": ' + text).not.toBeNull();
  const n = (s: string) => Number(s.replace(/,/g, ''));
  return { text, from: n(m![1]), to: n(m![2]), total: n(m![3]) };
};

const openConsole = async (page: Page) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto(CONSOLE);
  /* the catalogue arrives in slices, so the first page of rows is what says it is ready */
  await expect(page.locator('#hyt-cat-view-range')).toContainText('of', { timeout: 60000 });
  await expect(rows(page).first()).toBeVisible({ timeout: 60000 });
};

test('paging moves the range and the rows', async ({ page }) => {
  await openConsole(page);

  const first = await rangeOf(page);
  expect(first.from, 'the first page does not start at row 1').toBe(1);
  expect(first.to, 'the first page is not twenty-five rows').toBe(25);
  expect(await rows(page).count(), 'the first page does not draw twenty-five rows').toBe(25);
  const firstTitle = await rows(page).first().innerText();

  await page.locator('[data-page="next"]').click();
  const second = await rangeOf(page);
  expect(second.from, 'Next did not move to row 26').toBe(26);
  expect(second.to, 'Next did not end at row 50').toBe(50);
  expect(await rows(page).count()).toBe(25);
  expect(await rows(page).first().innerText(), 'Next drew the same rows again').not.toBe(firstTitle);
  await expect(page.locator('#hyt-cat-view-page-of')).toHaveText(/^Page 2 of [\d,]+$/);

  await page.locator('[data-page="last"]').click();
  const last = await rangeOf(page);
  expect(last.to, 'Last does not end on the last row of the table').toBe(first.total);
  await expect(page.locator('[data-page="next"]'), 'Next is still live on the last page').toBeDisabled();
  await expect(page.locator('[data-page="last"]'), 'Last is still live on the last page').toBeDisabled();

  await page.locator('[data-page="first"]').click();
  const back = await rangeOf(page);
  expect(back.from, 'First did not come back to row 1').toBe(1);
  await expect(page.locator('[data-page="prev"]'), 'Previous is live on the first page').toBeDisabled();

  /* the page size is the reader's: fifty rows is fifty rows, and the range says so */
  await page.locator('#hyt-cat-view-size').selectOption('50');
  const bigger = await rangeOf(page);
  expect(bigger.from).toBe(1);
  expect(bigger.to, 'fifty rows a page did not end at row 50').toBe(50);
  expect(await rows(page).count(), 'the table did not draw fifty rows').toBe(50);
});

test('a filter narrows the count and resets to page one', async ({ page }) => {
  await openConsole(page);
  const all = await rangeOf(page);

  /* somewhere in the middle first, so "back to page one" is something that had to happen */
  await page.locator('#hyt-cat-view-jump').fill('3');
  await page.locator('[data-page-go]').click();
  await expect(page.locator('#hyt-cat-view-page-of')).toHaveText(/^Page 3 of [\d,]+$/);
  const paged = await rangeOf(page);
  expect(paged.from, 'go-to-page did not reach page three').toBe(51);

  await page.locator('[data-search]').fill('python');
  await expect(page.locator('#hyt-cat-view-range')).not.toHaveText(paged.text);
  const filtered = await rangeOf(page);
  expect(filtered.from, 'a filter did not put the table back on page one').toBe(1);
  expect(filtered.total, 'the filter did not narrow the total').toBeLessThan(all.total);
  expect(filtered.total, 'the filter matched nothing, so this proves nothing').toBeGreaterThan(0);
  await expect(page.locator('#hyt-cat-view-page-of')).toHaveText(/^Page 1 of [\d,]+$/);
  /* and every row on screen matches */
  const titles = await rows(page).allInnerTexts();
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
  await expect(page.locator('#hyt-cat-view-range')).toContainText('of', { timeout: 60000 });
  expect((await rowBox()).height, 'the reloaded table is not at the zoom that was chosen').toBeLessThan(normal.box.height);
});

test('a linked view opens on the page, filters and zoom it names', async ({ page }) => {
  await openConsole(page);
  await page.locator('[data-search]').fill('data');
  await page.locator('[data-page="next"]').click();
  await page.locator('.hyt-zoom-btn[data-zoom="115"]').click();
  await expect(page).toHaveURL(/q=data/);
  await expect(page).toHaveURL(/page=2/);
  const linked = await rangeOf(page);

  await page.reload();
  await expect(page.locator('[data-search]')).toHaveValue('data', { timeout: 45000 });
  await expect(page.locator('#hyt-cat-view-scroll')).toHaveAttribute('data-zoom', '115', { timeout: 45000 });
  await expect(page.locator('#hyt-cat-view-range')).toContainText('of', { timeout: 60000 });
  const reopened = await rangeOf(page);
  expect(reopened.text, 'the reloaded view is not the page that was linked').toBe(linked.text);
});
