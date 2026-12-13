import { test, expect } from '@playwright/test';
import { waitForSearchResults } from './search-results-ready';
import { waitForFigureSettled } from './count-settled';

/* The 512 live postings are part of what a visitor is searching. Before this, a query that
   only a posting matched answered "No results found", because the unified search indexed
   courses and internships and never jobs.

   The wait used to be `not.toHaveText('0')` on the Jobs tab, which the page satisfies before it
   has counted anything: the slot ships with "…", not "0". So the assertion was true on an unread
   page, and the card read below it could land on a page that had not rendered. It waits for the
   page's counted state now, then asserts the count is a real number of postings - see
   tests/search-results-ready.ts. */

const num = (text: string | null) => Number(String(text || '0').replace(/[^\d]/g, '') || 0);

async function jobCount(page) {
  /* The tab's number counts up from zero when the page opens (js/count-up.js), so a read taken
     while it is still counting is a frame of the animation, not the count. Wait for the figure to
     settle before reading it. */
  await waitForFigureSettled(page, '#tab-count-jobs');
  return num(await page.locator('#tab-count-jobs').textContent());
}

test('a query only a job posting matches returns that posting, and its link opens the same posting', async ({ page }) => {
  await page.goto('/pages/search.html?q=' + encodeURIComponent('Cost Control Engineer'));
  await waitForSearchResults(page, 'Cost Control Engineer');

  const jobs = await jobCount(page);
  expect(jobs, `the results page counted ${jobs} job postings for "Cost Control Engineer"`).toBeGreaterThan(0);
  await expect(page.locator('h2', { hasText: /^Jobs \(/ })).toBeVisible();

  /* The search page draws a posting with the board's card, so the title is the card's own heading
     rather than the first div inside the link. The assertion has not moved: the link must open the
     posting it came from. */
  const firstCard = page.locator('#search-results-root .hyt-job-card').first();
  await expect(firstCard).toBeVisible({ timeout: 25000 });
  const cardTitle = ((await firstCard.locator('h3').first().textContent()) || '').trim();
  expect(cardTitle.length).toBeGreaterThan(3);
  const firstLink = firstCard.locator('a[href^="details.html?type=job"]').first();

  await firstLink.click();
  /* the id is the posting's stored id (its apply url, encoded), not a display slug: this used to
     expect `id=job-`, which was the browser's own format and named nothing the account could
     hold. What matters is that the link opens the posting it came from, which is the line below. */
  await expect(page).toHaveURL(/details\.html\?type=job&id=/);
  await expect(page.locator('#details-root')).toContainText(cardTitle, { timeout: 25000 });
});

test('the All tab names no count, because its old number counted the providers twice', async ({ page }) => {
  await page.goto('/pages/search.html?q=' + encodeURIComponent('Cost Control Engineer'));
  await waitForSearchResults(page, 'Cost Control Engineer');
  /* It used to print courses + internships + jobs + providers, and every provider in that tab is
     already inside the course rows above it, so the total counted the same rows twice while
     reading as "results". The tab keeps its name and loses the number. */
  await expect(page.locator('#tab-count-all')).toHaveCount(0);
  await expect(page.locator('[data-search-tab="all"]')).toHaveText(/^All$/);
});
