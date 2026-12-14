import { test, expect, Page } from '@playwright/test';

/* What a course page says about where the course belongs.
 *
 * The block used to be a keyword lookup: "python" in a title produced six chips under a "Tracks
 * Unlocked" heading, and 9,344 of 10,270 rows produced two generic chips that were not topics,
 * tracks or career paths. None of those labels was a track and every chip opened a text search.
 *
 * These hold the rule a reader can check: the track chip is the row's own track and opens the
 * catalogue filtered to it, there is no related-searches block at all (it was three canned chip
 * sets picked by a keyword in the title), and a row with nothing to say gets no section rather
 * than chips that say nothing.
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
  await expect(heading).toHaveText('Track');

  const chip = page.locator('#course-track a');
  await expect(chip).toHaveCount(1);
  await expect(chip).toHaveAttribute('href', 'courses.html?track=ai-deeplearning');
  await expect(chip).toHaveText('AI & Deep Learning');

  /* this row used to carry five related searches beside the chip; the block is deleted, so the
     section is the chip and nothing else */
  await expect(page.locator('#related-searches')).toHaveCount(0);
  /* The section is the chip and, since US1400, the roadmap link when the course sits on a shipped
     ladder. Nothing else: no related searches, no second chip. #course-track still holds the chip
     alone, so the roadmap control cannot be mistaken for a second track. */
  await expect(page.locator('#course-track a')).toHaveCount(1);
  await expect(page.locator('.details-section-card a')).toHaveCount(2);
  await expect(page.locator('.details-section-card a[href*="roadmap.html?track="]')).toHaveCount(1);
  const arrows = await page.locator('.details-section-card a').evaluateAll((els) => els.filter((e) => (e.textContent || '').indexOf('\u2192') >= 0).length);
  expect(arrows).toBe(0);

  // nothing promises a membership the page cannot show
  await expect(page.locator('body')).not.toContainText('Tracks Unlocked');

  // and the chip really lands on the filtered catalogue
  await chip.click();
  await page.waitForURL(/courses\.html\?track=ai-deeplearning/);
  /* The count line is gone (#1930): the catalogue publishes its sentence on the document element
     and the rail's head shows it. The chip still has to land on the filtered list, so this waits on
     the published sentence rather than on a line the page no longer draws. */
  await expect.poll(
    () => page.evaluate(() => document.documentElement.getAttribute('data-catalogue-count') || ''),
    { timeout: 30000 },
  ).toContain('of 427 records');
});

test('a course with no track and no search gets no such block at all', async ({ page }) => {
  await openCourse(page, GENERAL_ROW);
  await expect(page.locator('#course-track')).toHaveCount(0);
  await expect(page.locator('#related-searches')).toHaveCount(0);
  const text = await page.locator('body').innerText();
  expect(text).not.toContain('Related Searches');
});
