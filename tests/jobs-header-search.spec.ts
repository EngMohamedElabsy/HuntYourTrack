import { test, expect } from '@playwright/test';

/* The header search box used to mount on the jobs page with no callbacks, so typing a role and
   pressing Enter left for /pages/search.html, which answers with courses: the wrong catalogue,
   and the query the visitor typed was thrown away. The header now drives the page's own job
   filter. The assertion is the whole behaviour: same page, query in the page filter, fewer rows.

   At phone width the header box is collapsed by the layout (measured 0x0 at 375px) and the page's
   own search box is the entry point, so the mobile run proves that one filters instead. */

async function countLine(page) {
  const count = page.locator('#hyt-job-count');
  await expect(count).toContainText('live postings', { timeout: 25000 });
  return (await count.textContent()) || '';
}

test('the header search on the jobs page filters the jobs on the page instead of leaving for the course search', async ({ page }) => {
  await page.goto('/pages/jobs.html');
  const before = await countLine(page);
  expect(before).toMatch(/of \d+/);

  const header = page.locator('#hyt-topbar-search-input');
  const box = await header.boundingBox();

  if (!box || box.width === 0) {
    const q = page.locator('#hyt-job-q');
    await expect(q).toBeVisible();
    await q.fill('engineer');
    await q.press('Enter');
    await expect(page).toHaveURL(/\/pages\/jobs\.html$/);
    await expect(page.locator('#hyt-job-count')).not.toHaveText(before, { timeout: 10000 });
    return;
  }

  await header.click();
  await header.fill('engineer');
  await header.press('Enter');

  await expect(page).toHaveURL(/\/pages\/jobs\.html$/, { timeout: 5000 });
  await expect(page.locator('#hyt-job-q')).toHaveValue('engineer');
  await expect(page.locator('#hyt-job-count')).not.toHaveText(before, { timeout: 10000 });
  await expect(page.locator('#hyt-job-count')).toContainText('live postings');
});
