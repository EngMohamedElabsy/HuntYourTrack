import { test, expect } from '@playwright/test';

const front = '#course-card-learning-fixtures .hyt-3d-front';

test('course cards present recorded topics or descriptions, without guessing either', async ({ page }) => {
  await page.goto('/pages/courses.html');
  await page.waitForFunction(() => Boolean((window as any).HYT_CARDS));
  await page.evaluate(() => {
    const { renderUnifiedCard } = (window as any).HYT_CARDS;
    const root = document.createElement('section');
    root.id = 'course-card-learning-fixtures';
    root.innerHTML = [
      renderUnifiedCard({ id: 'topics', title: 'Full stack', skills: ['Front end', 'Back end', ' front end ', null, 2, 'Data & APIs'] }),
      renderUnifiedCard({ id: 'description', title: 'Full Stack Open', description: 'Learn React, Redux, Node.js, MongoDB, GraphQL and TypeScript in one modern JavaScript curriculum.' }),
      renderUnifiedCard({ id: 'title-only', title: 'Cisco CCNA' }),
      renderUnifiedCard({ id: 'track-fallback', title: 'Software engineering', track: 'software-engineering' }),
      renderUnifiedCard({ id: 'posting', title: 'Internship', skills: ['Front end'], description: 'Sample internship description.' }, 'internship'),
    ].join('');
    document.body.append(root);
  });
  /* 20 December: the skills are named one pill each, and the sentence that said the reader would
     learn things is gone. The record's own list is what is named: the fixture repeats " front end "
     and carries a null and a number, and neither reaches the card. */
  await expect(page.locator('[data-id="topics"] .hyt-3d-front .hyt-front-skills .hyt-skill-pill')).toHaveText(['Front end', 'Back end', 'Data & APIs']);
  await expect(page.locator('.hyt-card-learning')).toHaveCount(0);
  /* The record's own skills are the only pills in the skills row, and the row says so. */
  await expect(page.locator('[data-id="topics"] .hyt-3d-front [data-front-skills] .hyt-skills-label')).toHaveText('Skills:');
  /* A row that publishes no skills gets the track's list in its own labelled row, never merged into
     the record's list and never drawn beside it. */
  await expect(page.locator('[data-id="track-fallback"] .hyt-3d-front [data-front-skills-track] .hyt-skills-label')).toHaveText('Skills this track usually needs:');
  await expect(page.locator('[data-id="track-fallback"] .hyt-3d-front .hyt-front-skills--track .hyt-skill-pill')).toHaveText(['Python', 'Algorithms']);
  await expect(page.locator('[data-id="topics"] .hyt-3d-front .hyt-front-skills--track')).toHaveCount(0);
  await expect(page.locator('[data-id="description"] .hyt-3d-front .hyt-card-desc')).toHaveText('About this course: Learn React, Redux, Node.js, MongoDB, GraphQL and TypeScript in one modern JavaScript curriculum.');
  await expect(page.locator('[data-id="title-only"] .hyt-3d-front .hyt-front-skills, [data-id="title-only"] .hyt-3d-front .hyt-card-desc')).toHaveCount(0);
  await expect(page.locator('[data-id="posting"] .hyt-3d-front .hyt-card-desc')).toHaveText('Sample internship description.');
});
