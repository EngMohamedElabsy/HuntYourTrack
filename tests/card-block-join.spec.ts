import { test, expect } from '@playwright/test';
import { waitForJobBoardFiltered } from './job-board-ready';

/* The card prints one line and the stored text is blocks. A header that runs into the sentence
   under it has no terminator on its left, so the card joins those two with a separator instead of
   a space: "Reports to the CTO / VP Engineering · You lead a team". Prose keeps its plain space.
   And a bracketed segment is never deleted from the text on its way to the page: the ingestion
   unwraps it, so no card prints a hole like "(e.g., )". */

test('a card joins a header to the sentence under it with a separator, and prints no hole', async ({ page }) => {
  await page.goto('/pages/jobs.html');
  await expect(page.locator('#hyt-job-q')).toBeAttached({ timeout: 20000 });
  await page.fill('#hyt-job-q', 'Dopay');
  /* the board redraws from the filter; read it once it says it is filtered to Dopay, not at a
     guessed 1200ms (tests/job-board-ready.ts) */
  await waitForJobBoardFiltered(page, 'Dopay');
  const card = page.locator('.hyt-job-card', { hasText: 'Engineering Manager' }).first();
  await card.waitFor({ timeout: 20000 });
  const text = (await card.locator('.hyt-job-sum').textContent()).replace(/\s+/g, ' ').trim();
  expect(text).toContain('Reports to the CTO / VP Engineering \u00b7 You lead a team');
  expect(text).not.toContain('\u00b7 \u00b7');
  expect(text).not.toMatch(/\(\s*\)/);
  expect(text).not.toContain('[');
});

/* A single line break is the same case as a blank line. Sahl's senior engineering posting puts
   "About Sahl" on its own line with one newline under it, and the card used to print
   "About Sahl Sahl is transforming" while the sibling posting on the same board joined correctly. */

test('a header separated from its sentence by a single line break also gets the separator', async ({ page }) => {
  await page.goto('/pages/jobs.html');
  await expect(page.locator('#hyt-job-q')).toBeAttached({ timeout: 20000 });
  await page.fill('#hyt-job-q', 'Sahl');
  await waitForJobBoardFiltered(page, 'Sahl');
  const card = page.locator('.hyt-job-card', { hasText: 'Senior Software Development Engineer' }).first();
  await card.waitFor({ timeout: 20000 });
  const text = (await card.locator('.hyt-job-sum').textContent()).replace(/\s+/g, ' ').trim();
  expect(text).toContain('About Sahl \u00b7 Sahl is transforming');
  expect(text).not.toContain('About Sahl Sahl');
});
