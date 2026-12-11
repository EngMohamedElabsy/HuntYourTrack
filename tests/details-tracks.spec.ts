import { test, expect, Page } from '@playwright/test';

/* What a course page says about where the course belongs.
 *
 * The block used to be a keyword lookup: "python" in a title produced six chips under a "Tracks
 * Unlocked" heading, and 9,344 of 10,270 rows produced two generic chips that were not topics,
 * tracks or career paths. None of those labels was a track and every chip opened a text search.
 *
 * These hold the rule a reader can check: the track chip is the row's own track and opens the
 * catalogue filtered to it, related searches are named as searches and carry no arrow, and a row
 * with nothing to say gets no section rather than two chips that say nothing.
 */

const CS50_AI = 'course-ai-02';            // track ai-deeplearning, no skills, "Python" in the title
const GENERAL_ROW = 'coursera-ecoAPNowEe22LAo38arT7w'; // track "general", no skills, no keyword

async function openCourse(page: Page, id: string) {
  await page.goto('/pages/details.html?id=' + encodeURIComponent(id));
  await expect(page.locator('h1')).toBeVisible({ timeout: 45000 });
  await page.waitForTimeout(600);
}

test('the track chip is the course\'s own track and opens that track, not a search', async ({ page }) => {
  await openCourse(page, CS50_AI);

  const heading = page.locator('.details-section-card h2', { hasText: 'Track' }).first();
  await expect(heading).toHaveText('Track & Related Searches');

  const chip = page.locator('#course-track a');
  await expect(chip).toHaveCount(1);
  await expect(chip).toHaveAttribute('href', 'courses.html?track=ai-deeplearning');
  await expect(chip).toHaveText('AI & Deep Learning');

  /* five related searches: the sixth, "AI & Deep Learning", is the track chip's own label, so it
     would be a second chip with the same words opening a different thing */
  await expect(page.locator('#related-searches a')).toHaveCount(5);
  const labels = await page.locator('#related-searches a').allTextContents();
  expect(labels).not.toContain('AI & Deep Learning');
  const arrows = await page.locator('#related-searches a').evaluateAll((els) => els.filter((e) => (e.textContent || '').indexOf('\u2192') >= 0).length);
  expect(arrows).toBe(0);
  /* the heading already names the group when the row has no skills, so no sub-label repeats it */
  await expect(page.locator('#related-searches a').first()).toHaveText(/AI & Deep Learning|Full-Stack/);

  // nothing promises a membership the page cannot show
  await expect(page.locator('body')).not.toContainText('Tracks Unlocked');

  // and the chip really lands on the filtered catalogue
  await chip.click();
  await page.waitForURL(/courses\.html\?track=ai-deeplearning/);
  await expect(page.locator('#courses-results-count')).toContainText('of 427 records', { timeout: 30000 });
});

test('a course with no track and no search gets no such block at all', async ({ page }) => {
  await openCourse(page, GENERAL_ROW);
  await expect(page.locator('#course-track')).toHaveCount(0);
  await expect(page.locator('#related-searches')).toHaveCount(0);
  const text = await page.locator('body').innerText();
  expect(text).not.toContain('Track &');
  expect(text).not.toContain('Related Searches');
});
