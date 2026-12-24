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
  /* The record paints before the page is finished with it. When the row is already in hand, the
     ladders are read beside the catalogue and not waited on, and #details-ladder is filled by
     paintLadderLate when they land (details.html). That late block is the roadmap link in the
     track section, so the number of links in that section grows after the first paint. A read of
     it taken on a clock is a read of whichever half of that the machine had reached; on 16 Dec it
     counted the section before the ladders arrived and then failed when the link appeared.

     So the wait is on the read itself: the response the block is built from, then the frame that
     paints it. Nothing here assumes whether this course has a ladder - only that the page has
     finished asking. */
  const ladders = page.waitForResponse((r) => r.url().includes('/data/track-ladders.json'), { timeout: 45000 });
  await page.goto('/pages/details.html?id=' + encodeURIComponent(id));
  await expect(page.locator('h1')).toBeVisible({ timeout: 45000 });
  await ladders;
  await page.evaluate(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  }));
}

test('the track chip is the course\'s own track and opens that track, not a search', async ({ page }) => {
  await openCourse(page, CS50_AI);

  const heading = page.locator('.details-section-card h2', { hasText: 'Track' }).first();
  /* The section is named by the groups it draws, and since #3208 a course whose row carries a
     skills list names it beside the track - "Track & Skills You Will Gain". The promise this file
     holds is that the track is the section's first group and that the chip is the course's own
     track, so the heading is matched as that composition and not as one fixed string that goes
     stale the next time a group is added. */
  await expect(heading).toHaveText(/^Track(?: & (?:Topics|Skills You Will Gain))*$/);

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
  /* The section is the track chip and, when the course sits on a shipped ladder, the roadmap link
     that continues it. Whether this course is on a ladder is a fact in track-ladders.json, not
     something this file may assume: the ladders match courses by their skills, and a course that
     matches none of them correctly draws no roadmap link rather than a dead one. So the count is
     the relationship - one link, or two where the second is the roadmap - and never a bare number
     that turns red when the ladder data moves. */
  /* The section that holds the chip, and the two kinds of link it may hold. The relationship is
     asserted in the direction that waits: exactly one link that is not the roadmap's (the chip),
     and then the total, read once the page has finished asking. The old shape read the total and
     subtracted from it, so a total taken before the ladders landed turned into an expectation
     that the roadmap link must not exist. */
  const section = page.locator('.details-section-card').filter({ has: page.locator('#course-track') });
  await expect(section.locator('a:not([href*="roadmap.html?track="])'),
    'the track section is the chip and nothing else').toHaveCount(1);
  const sectionLinks = await section.locator('a').count();
  expect(sectionLinks === 1 || sectionLinks === 2, 'the track section is the chip, and the roadmap link only where a ladder holds the course').toBe(true);
  await expect(section.locator('a[href*="roadmap.html?track="]')).toHaveCount(sectionLinks - 1);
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
  /* The total is NOT pinned here, and that is the point.
   *
   * This assertion used to read `toContain('of 427 records')`. The number is the catalogue's own
   * count for the filtered track, so every harvest that adds a course moved it: on 15 December the
   * harvest added rows and this line went red while the page was doing exactly what it promises. A
   * hand-written copy of the data is not a gate - it is the same defect as the README's figures and
   * the field map's per-discipline counts, and re-pinning it by hand is the same mistake one
   * harvest later.
   *
   * What is held instead is the shape the page promises and one relationship that does not move:
   * the list says what it drew and how many rows matched, and the total can never exceed the number
   * of course rows the catalogue the page loaded actually holds. Since his words of 22 December the
   * two numbers are figures (data-catalogue-figures, drawn into the rail's head) rather than a
   * sentence, so this reads the figures and the shape that belongs to a filtered list. */
  const figures = () => page.evaluate(() => {
    const raw = document.documentElement.getAttribute('data-catalogue-figures');
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed.figures) ? parsed.figures as { v: string; l: string }[] : null;
    } catch (e) { return null; }
  });
  /* A narrowed list publishes its own figures: what it drew, how many rows matched, and then the
     parts of that matching list (courses.html's narrowed branch, "catalogue courses" and "added by
     admin", a part left out when it is zero). The two figures this spec reads are the first two;
     the shape is matched rather than pinned to two, because a track filter whose rows came from the
     catalogue publishes the parts beside them. An unfiltered list is the site's lists instead, so
     this waits for the shape that belongs to a track filter rather than for the first paint. */
  await expect.poll(async () => (await figures() || []).map(figure => figure.l).join('+'), { timeout: 30000 })
    .toMatch(/^shown\+matching(\+(catalogue courses|added by admin))*$/);
  const shownAndMatching = (await figures())!;
  const shown = Number(shownAndMatching[0].v.replace(/,/g, ''));
  const total = Number(shownAndMatching[1].v.replace(/,/g, ''));
  expect(shown, 'the list drew something').toBeGreaterThan(0);
  expect(total, 'and the total it reports is at least what it drew').toBeGreaterThanOrEqual(shown);
  const catalogueRows = await page.evaluate(async () => {
    const res = await fetch('/data/courses-catalog.json');
    const doc = await res.json();
    return Array.isArray(doc) ? doc.length : (doc.courses || []).length;
  });
  expect(total).toBeLessThanOrEqual(catalogueRows);
});

test('a course with no track and no search gets no such block at all', async ({ page }) => {
  await openCourse(page, GENERAL_ROW);
  await expect(page.locator('#course-track')).toHaveCount(0);
  await expect(page.locator('#related-searches')).toHaveCount(0);
  const text = await page.locator('body').innerText();
  expect(text).not.toContain('Related Searches');
});
