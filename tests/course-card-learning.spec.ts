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
  /* 21 December, his words: the card carries too much, so the face keeps only what decides whether
     to open it and the skills move to the back. The face prints none of them and no label at all -
     the colour of the chips says what they are. The back prints the record's own list, one chip
     each, with the same de-duplication and the same refusal of a null and a number. */
  await expect(page.locator('[data-id="topics"] .hyt-3d-front .hyt-skill-pill')).toHaveCount(0);
  await expect(page.locator('[data-id="topics"] .hyt-3d-front .hyt-skills-label')).toHaveCount(0);
  await expect(page.locator('.hyt-card-learning')).toHaveCount(0);
  await expect(page.locator('[data-id="topics"] .hyt-3d-back .hyt-back-chips--skills .hyt-back-chip')).toHaveText(['Front end', 'Back end', 'Data & APIs']);
  /* A row that publishes no skills gets the track's list on the back, never merged into the
     record's list and never drawn beside it. */
  await expect(page.locator('[data-id="track-fallback"] .hyt-3d-back .hyt-back-chips--skills .hyt-back-chip')).toHaveText(['Python', 'Algorithms']);
  await expect(page.locator('[data-id="track-fallback"] .hyt-3d-front .hyt-skill-pill')).toHaveCount(0);
  await expect(page.locator('[data-id="description"] .hyt-3d-front .hyt-card-desc')).toHaveText('Learn React, Redux, Node.js, MongoDB, GraphQL and TypeScript in one modern JavaScript curriculum.');
  await expect(page.locator('[data-id="title-only"] .hyt-3d-front .hyt-front-skills, [data-id="title-only"] .hyt-3d-front .hyt-card-desc')).toHaveCount(0);
  await expect(page.locator('[data-id="posting"] .hyt-3d-front .hyt-card-desc')).toHaveText('Sample internship description.');
});
