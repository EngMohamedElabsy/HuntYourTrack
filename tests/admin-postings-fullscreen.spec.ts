import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN } from './support/sign-in';

/* The postings board is the jobs export, and it was the one table on the console with no Full
 * screen control: every other page's table gets one from admin-groups, the postings board is not
 * one of the five groups, so it was skipped. The control sits in the row that holds its CSV
 * button, and Escape leaves it, the way Escape leaves the plan's full screen. */

const SITE = process.env.HYT_APP_ORIGIN || LITE_ORIGIN;
test.setTimeout(120_000);

async function openPostings(page: any) {
  await signIn(page, 'youssef.kamal@example.com', { origin: SITE, landing: /admin\.html/ });
  await page.goto(SITE + '/pages/admin.html');
  await page.evaluate(() => (window as any).HYT_WORKSPACE.select('postings'));
  await expect(page.locator('[data-ws-section="postings"]')).toHaveClass(/active/, { timeout: 20000 });
  await expect(page.locator('#admin-post-rows tr').first()).toBeVisible({ timeout: 30000 });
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
