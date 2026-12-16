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

  /* the page reads the registry, then the catalogue, and the grid settles last. It is settled when
     it holds cards, or when it says in words why it holds none. */
  await expect
    .poll(async () => page.evaluate(() => {
      const words = (document.getElementById('hyt-provider-courses')?.textContent || '').replace(/\s+/g, ' ').trim();
      const cards = document.querySelectorAll('#hyt-provider-courses .hyt-unified-card, #hyt-provider-courses .hyt-card').length;
      return cards > 0 || words.length > 40 ? 'settled' : 'waiting';
    }), { timeout: 30000 })
    .toBe('settled');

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
  /* The rule is unchanged - a number is never printed above a box the page is not filling - but the
     page satisfies it differently now: when it cannot fill the grid it draws no count figure at all
     and says the number once, inside the sentence that explains why the list is not there. So the
     assertion moves to where the product keeps the rule rather than to the shape it used to have. */
  if (state.cards === 0) {
    expect(state.count, 'no count figure is drawn over an empty box').toBe('');
    expect(state.words.length, 'the grid under the count is not an empty box').toBeGreaterThan(40);
    const formatted = new RegExp(`\\b${String(providerRow.course_count).replace(/\B(?=(\d{3})+(?!\d))/g, ',?')}\\b`, 'g');
    const mentions = (state.words.match(formatted) || []).length;
    expect(mentions, 'the directory\'s number appears exactly once in that state').toBe(1);
    expect(state.words, 'it says what is happening').toMatch(/still being mapped|could not be drawn|none of the rows/i);
  } else {
    /* the grid filled, so the count figure is the directory row's own number */
    const shown = Number((state.count.match(/^([\d,]+)/) || [])[1].replace(/,/g, ''));
    expect(state.count, 'the line names a count and the word courses').toMatch(/^[\d,]+ courses?$/);
    expect(shown, 'the count is the directory row\'s own course_count').toBe(Number(providerRow.course_count));
  }
});
