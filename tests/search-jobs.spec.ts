import { test, expect } from '@playwright/test';

/* The 512 live postings are part of what a visitor is searching. Before this, a query that
   only a posting matched answered "No results found", because the unified search indexed
   courses and internships and never jobs. */

test('a query only a job posting matches returns that posting, and its link opens the same posting', async ({ page }) => {
  await page.goto('/pages/search.html?q=' + encodeURIComponent('Cost Control Engineer'));

  await expect(page.locator('#tab-count-jobs')).not.toHaveText('0', { timeout: 25000 });
  await expect(page.locator('h2', { hasText: /^Jobs \(/ })).toBeVisible();

  const firstLink = page.locator('a[href^="details.html?type=job"]').first();
  const cardTitle = (await firstLink.locator('div').first().textContent() || '').trim();
  expect(cardTitle.length).toBeGreaterThan(3);

  await firstLink.click();
  /* the id is the posting's stored id (its apply url, encoded), not a display slug: this used to
     expect `id=job-`, which was the browser's own format and named nothing the account could
     hold. What matters is that the link opens the posting it came from, which is the line below. */
  await expect(page).toHaveURL(/details\.html\?type=job&id=/);
  await expect(page.locator('#details-root')).toContainText(cardTitle, { timeout: 25000 });
});

test('the All tab counts the postings with the courses and internships', async ({ page }) => {
  await page.goto('/pages/search.html?q=' + encodeURIComponent('Cost Control Engineer'));
  await expect(page.locator('#tab-count-jobs')).not.toHaveText('0', { timeout: 25000 });
  const num = async (sel: string) => Number((await page.locator(sel).textContent() || '0').replace(/[^0-9]/g, ''));
  const all = await num('#tab-count-all');
  const parts = (await num('#tab-count-courses')) + (await num('#tab-count-internships')) + (await num('#tab-count-jobs')) + (await num('#tab-count-orgs'));
  expect(all).toBe(parts);
});
