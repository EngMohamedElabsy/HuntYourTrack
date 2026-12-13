import { test, expect } from '@playwright/test';

/* This spec used to assert the opposite of what it asserts now, and the history is the point.

   providers.html has its own provider filter (#hyt-prov-q), and the header box used to mount with
   no callbacks, so Enter left for the unified search page and the query was dropped. The fix then
   made both boxes filter the directory in place, and this spec held that: same page, fewer rows.

   That premise has gone the same way it went on the jobs board. The search page answers providers
   itself (matchedOrgs, a Providers tab counted from the same rows this page lists), so leaving the
   directory no longer means losing the question. US1053 made Enter the site-wide question on every
   public search box; this page keeps that rule now, and names its own tab so a reader who asked
   about a provider does not land on courses first.

   At phone width the header box is collapsed by the layout, so the mobile run proves the page's
   own box carries the same rule. */

test('Enter on the providers page asks the whole site and opens the providers tab', async ({ page }) => {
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
    await q.press('Enter');
  } else {
    await header.click();
    await header.fill('harvard');
    await header.press('Enter');
  }

  /* The rule in one line: the query is in the address, and the tab that answers a providers
     question is the one that opened. */
  await expect(page).toHaveURL(/\/pages\/search\.html\?q=harvard&tab=orgs$/, { timeout: 15000 });
  await expect(page.locator('#hyt-search-tab-orgs')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#unified-search-input')).toHaveValue('harvard');

  /* The count is painted after the provider index lands, and it starts as an ellipsis, so this
     waits for a real number rather than reading whatever the span says first. */
  const orgsTabCount = page.locator('#tab-count-orgs');
  await expect(orgsTabCount).toHaveText(/[1-9][0-9,]*/, { timeout: 30000 });
  await expect(page.locator('#search-results-root')).toContainText(/harvard/i);
});
