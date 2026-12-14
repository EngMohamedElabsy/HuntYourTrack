import { test, expect } from '@playwright/test';

/* An unfiltered search shows results.
 *
 * The owner's search page said "72 catalogue results" over an empty body and a line telling him to
 * tick Students or Employers under Results from, with all four TYPE counts reading 0. The audience
 * boxes were unticked because the state is restored from ?audience= and from localStorage
 * (hyt_search_audience_v1), and both of them carry "" once a reader has unticked both boxes - so a
 * stale "" put the page in a state where nothing was drawn and the only way out was a control the
 * message had to name.
 *
 * An empty selection is now read as "no filter": the boxes keep the checked state the markup gives
 * them, the address bar is rewritten to say both, and a plain search draws cards. This holds the
 * page to that, and to the count line agreeing with what is drawn. */

test('an empty audience in the address bar means no filter, and a plain search draws cards', async ({ page }) => {
  await page.goto('/pages/search.html?q=python&audience=');

  const students = page.locator('#hyt-audience-students');
  const employers = page.locator('#hyt-audience-employers');
  await expect(students).toBeChecked();
  await expect(employers).toBeChecked();

  /* The dead end: nothing drawn, and a sentence naming a control instead of a result. */
  await expect(page.locator('#hyt-search-audience-none')).toHaveCount(0);

  const cards = page.locator('#search-results-root .hyt-unified-card');
  await expect(cards.first()).toBeVisible({ timeout: 20000 });
  expect(await cards.count()).toBeGreaterThan(0);

  /* The count line is the catalogue answer the TYPE tabs add up to, so it cannot be empty while
     cards are on the page, and it cannot be a zero. */
  const line = page.locator('#search-facet-count');
  await expect(line).not.toBeEmpty();
  const text = (await line.textContent()) || '';
  expect(text).toMatch(/\d+\s+catalogue\s+results?/i);
  expect(Number(text.replace(/[^\d]/g, ''))).toBeGreaterThan(0);

  /* And the state the page decided on is written back, so a reload does not land on the old one. */
  expect(new URL(page.url()).searchParams.get('audience')).toBe('students,employers');
});

test('unticking both boxes in the session still says what is off, and ticking one brings results back', async ({ page }) => {
  await page.goto('/pages/search.html?q=python');
  await expect(page.locator('#search-results-root .hyt-unified-card').first()).toBeVisible({ timeout: 20000 });

  /* At phone width the rail is one button that opens the same items (filter-rail.css), so the boxes
     are behind it. The toggle is not rendered on desktop, where they are already open. */
  const railToggle = page.locator('#search-facets-toggle');
  if (await railToggle.isVisible()) await railToggle.click();

  await page.locator('#hyt-audience-students').uncheck();
  await page.locator('#hyt-audience-employers').uncheck();
  const message = page.locator('#hyt-search-audience-none');
  await expect(message).toBeVisible();
  await expect(message).toContainText('Tick Students or Employers');

  await page.locator('#hyt-audience-employers').check();
  await expect(page.locator('#hyt-search-audience-none')).toHaveCount(0);
  await expect(page.locator('#search-results-root .hyt-unified-card').first()).toBeVisible({ timeout: 20000 });
});
