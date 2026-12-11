import { test, expect } from '@playwright/test';

/* Same defect as the jobs page, one page further along: providers.html has its own provider
   filter (#hyt-prov-q) but the header box mounted with no callbacks, so Enter left for the
   unified search page and the query was dropped. At phone width the header box is collapsed and
   the filter rail folds behind its Filters button, so the mobile run opens that button and proves
   the page's own box filters from there. */

test('the header search on the providers page filters the providers on the page', async ({ page }) => {
  await page.goto('/pages/providers.html');
  const count = page.locator('#hyt-prov-count');
  await expect(count).toContainText(/provider/, { timeout: 25000 });
  const before = (await count.textContent()) || '';
  expect(before).toMatch(/\d/);

  const header = page.locator('#hyt-topbar-search-input');
  const box = await header.boundingBox();

  if (!box || box.width === 0) {
    // The header box is collapsed at phone width and the rail folds behind its Filters button
    // (filter-rail.css, max-width 768px): open it, then the page's own box has to filter.
    const toggle = page.locator('#hyt-prov-filters-toggle');
    await expect(toggle, 'a phone visitor can open the filters').toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const q = page.locator('#hyt-prov-q');
    await expect(q, 'the filter rail starts folded on a phone').toBeHidden();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(q, 'the page search box is the entry point once the filters are open').toBeVisible();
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
