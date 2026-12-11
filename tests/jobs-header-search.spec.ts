import { test, expect } from '@playwright/test';

/* The header search box used to mount on the jobs page with no callbacks, so typing a role and
   pressing Enter left for /pages/search.html, which answers with courses: the wrong catalogue,
   and the query the visitor typed was thrown away. The header now drives the page's own job
   filter. The assertion is the whole behaviour: same page, query in the page filter, fewer rows.

   At phone width the header box is collapsed by the layout (measured 0x0 at 375px) and the page's
   filter rail folds behind its Filters button, so the mobile run opens that button and proves the
   page's own search box filters from there. */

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
    // At phone width the header box is collapsed by the layout and the page's filter rail folds
    // behind one button (filter-rail.css, max-width 768px), so the page's own search box is the
    // entry point one press away - and it still has to filter instead of leaving for the course
    // search.
    const toggle = page.locator('#hyt-job-filters-toggle');
    await expect(toggle, 'a phone visitor can open the filters').toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const q = page.locator('#hyt-job-q');
    await expect(q, 'the filter rail starts folded on a phone').toBeHidden();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(q, 'the page search box is the entry point once the filters are open').toBeVisible();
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
