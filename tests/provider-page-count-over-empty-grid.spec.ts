import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/* The provider page printed a course count over a grid it was not filling, and said nothing.

   The count is the directory's own number - 936 for the-open-university - and the grid under it is
   filled from the catalogue. When the rows could not be drawn the map ran inside the assignment, so
   the box stayed empty and the number stood over it with no explanation, for good. This test starves
   the catalogue (the file the rows come from is refused) and holds the page to the rule that came
   out of it: a number is never printed over a box the page is not filling.

   Measured on 276d891, without the guard: count "936 courses", grid empty, innerHTML 0 characters.
   With it: the same count and a sentence saying the catalogue holds 936 courses of this provider and
   none of the rows on this page could be drawn as a card, with the catalogue search named. */

test('a count is never printed over a grid the page is not filling', async ({ page }) => {
  await page.route('**/data/courses-catalog.json*', (route) => route.abort());

  await page.goto('/pages/provider.html?id=the-open-university');
  await expect(page.locator('#hyt-provider-hero h1')).not.toHaveText('Provider', { timeout: 20000 });

  /* the page reads the registry, then the catalogue, and the grid settles last */
  await expect
    .poll(async () => page.evaluate(() => (document.getElementById('hyt-provider-courses-count')?.textContent || '').trim()), { timeout: 30000 })
    .toMatch(/^[\d,]+ course/);

  const state = await page.evaluate(() => ({
    count: (document.getElementById('hyt-provider-courses-count')?.textContent || '').trim(),
    cards: document.querySelectorAll('#hyt-provider-courses .hyt-unified-card, #hyt-provider-courses .hyt-card').length,
    words: (document.getElementById('hyt-provider-courses')?.textContent || '').replace(/\s+/g, ' ').trim(),
  }));

  /* The count is the directory's own number, so the test reads the directory rather than pinning a
   * copy of it. It used to read `toBe('936 courses')`, which is this provider's course_count on the
   * day it was written: a harvest that changed that number turned this red while the page was doing
   * exactly what it promises. What is held is the relationship - the number on the page is the
   * number in the directory row for this provider - and the shape of the line around it. */
  const directory = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'frontend', 'data', 'providers.json'), 'utf8'));
  const providerRow = (Array.isArray(directory) ? directory : directory.providers || [])
    .find((entry) => entry && entry.slug === 'the-open-university');
  expect(providerRow && Number(providerRow.course_count), 'the directory records a course count for this provider').toBeGreaterThan(0);
  const shown = Number((state.count.match(/^([\d,]+)/) || [])[1].replace(/,/g, ''));
  expect(state.count, 'the line names a count and the word courses').toMatch(/^[\d,]+ courses?$/);
  expect(shown, 'the count is the directory row\'s own course_count').toBe(Number(providerRow.course_count));
  /* the box under the count is either filled with cards or says in words why it is not - never
     empty, and never silent */
  if (state.cards === 0) {
    expect(state.words.length, 'the grid under the count is not an empty box').toBeGreaterThan(40);
    const formatted = new RegExp(`\\b${String(providerRow.course_count).replace(/\B(?=(\d{3})+(?!\d))/g, ',?')}\\b`);
    expect(state.words, 'it names the number it is showing').toMatch(formatted);
    expect(state.words, 'it says what is wrong').toMatch(/could not be drawn|none of the rows/i);
    expect(state.words, 'it offers the way to see them').toMatch(/search the catalogue/i);
  }
});
