import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN } from './support/sign-in';

/* The postings board is the jobs export, and it was the one table on the console with no Full
 * screen control: every other page's table gets one from admin-groups, the postings board is not
 * one of the five groups, so it was skipped. The control sits in the row that holds its CSV
 * button, and Escape leaves it, the way Escape leaves the plan's full screen. */

const SITE = process.env.HYT_APP_ORIGIN || LITE_ORIGIN;
test.setTimeout(120_000);

/* The board's tbody holds a "Reading the postings…" row until the shipped file arrives, and that
 * row is a tr: a wait for "a row" is satisfied by the placeholder and proves nothing about the
 * board. Every wait here counts rows that are not the placeholder or the empty state. */
async function realRows(page: any) {
  await expect.poll(async () => page.locator('#admin-post-rows tr').evaluateAll((rs: Element[]) =>
    rs.filter((r) => !/Reading the postings|No postings to show/.test(r.textContent || '')).length),
  { timeout: 45000 }).toBeGreaterThan(0);
}

async function openPostings(page: any) {
  await signIn(page, 'youssef.kamal@example.com', { origin: SITE, landing: /admin\.html/ });
  await page.goto(SITE + '/pages/admin.html');
  await page.evaluate(() => (window as any).HYT_WORKSPACE.select('postings'));
  await expect(page.locator('[data-ws-section="postings"]')).toHaveClass(/active/, { timeout: 20000 });
  await realRows(page);
}

test('the postings export goes full screen, and Escape brings it back', async ({ page }) => {
  await openPostings(page);
  const sec = page.locator('[data-ws-section="postings"]');
  const btn = page.locator('#admin-post-actions .hyt-full-btn');
  await expect(btn).toBeVisible({ timeout: 20000 });
  /* it sits beside the CSV button it shares a row with, not in a row of its own */
  expect(await btn.evaluate((b: Element) => b.parentElement?.id)).toBe('admin-post-actions');
  await expect(btn).toHaveAttribute('aria-pressed', 'false');

  const wrap = page.locator('#admin-post-table').locator('xpath=..');
  const vp = page.viewportSize()!;

  await btn.click();
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
  await expect(btn).toHaveText('Exit full screen');
  await expect(sec).toHaveClass(/hyt-table-full/);
  /* the wrapper takes the window: as wide as the viewport, and taller than the 62vh cap it carries
     on the page */
  await expect.poll(async () => {
    const b = await wrap.boundingBox();
    return b ? Math.round(b.width) : 0;
  }, { timeout: 10000 }).toBeGreaterThanOrEqual(vp.width - 2);
  const box = (await wrap.boundingBox())!;
  expect(box.height).toBeGreaterThan(vp.height * 0.62 + 40);
  /* the board's rows are the board, not the placeholder, and the five columns fit the window: the
     reason to go full screen is to see more, so it must not need a sideways scroll to reach what
     the card already showed */
  await realRows(page);
  if (vp.width >= 1024) {
    const cols = await page.locator('#admin-post-table thead th').evaluateAll((ths: Element[]) =>
      ths.map((t) => Math.round(t.getBoundingClientRect().right)));
    expect(Math.max(...cols)).toBeLessThanOrEqual(vp.width - 2);
    expect(await page.evaluate(() => {
      const w = (document.getElementById('admin-post-table') as HTMLElement).parentElement as HTMLElement;
      return w.scrollWidth - w.clientWidth;
    })).toBeLessThanOrEqual(1);
  }
  /* the page behind it does not scroll */
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe('hidden');

  await btn.click();
  await expect(btn).toHaveAttribute('aria-pressed', 'false');
  await expect(sec).not.toHaveClass(/hyt-table-full/);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).not.toBe('hidden');
  await expect.poll(async () => {
    const b = await wrap.boundingBox();
    return b ? Math.round(b.height) : 0;
  }, { timeout: 10000 }).toBeLessThan(vp.height * 0.62 + 40);

  /* Escape is the other way out */
  await btn.click();
  await expect(sec).toHaveClass(/hyt-table-full/);
  await page.keyboard.press('Escape');
  await expect(sec).not.toHaveClass(/hyt-table-full/, { timeout: 10000 });
  await expect(btn).toHaveText('Full screen');
});
