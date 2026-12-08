import { test, expect } from '@playwright/test';

/* Same defect as the jobs page, one page further along: providers.html has its own provider
   filter (#hyt-prov-q) but the header box mounted with no callbacks, so Enter left for the
   unified search page and the query was dropped. At phone width the header box is collapsed by
   the layout, so the mobile run proves the page's own box filters instead. */

test('the header search on the providers page filters the providers on the page', async ({ page }) => {
  await page.goto('/pages/providers.html');
  const count = page.locator('#hyt-prov-count');
  await expect(count).toContainText(/provider/, { timeout: 25000 });
  const before = (await count.textContent()) || '';
  expect(before).toMatch(/\d/);

  const header = page.locator('#hyt-topbar-search-input');
  const box = await header.boundingBox();

  if (!box || box.width === 0) {
    const q = page.locator('#hyt-prov-q');
    await expect(q).toBeVisible();
    await q.fill('harvard');
    await expect(page).toHaveURL(/\/pages\/providers\.html$/);
    await expect(count).not.toHaveText(before, { timeout: 10000 });
    return;
  }

  await header.click();
  await header.fill('harvard');
  await header.press('Enter');

  await expect(page).toHaveURL(/\/pages\/providers\.html$/, { timeout: 5000 });
  await expect(page.locator('#hyt-prov-q')).toHaveValue('harvard');
  await expect(count).not.toHaveText(before, { timeout: 10000 });
  await expect(page.locator('#hyt-prov-list')).toContainText(/Harvard/i);
});
