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
      renderUnifiedCard({ id: 'posting', title: 'Internship', skills: ['Front end'], description: 'Sample internship description.' }, 'internship'),
    ].join('');
    document.body.append(root);
  });
  await expect(page.locator(`${front} .hyt-card-learning`)).toHaveText(["What you'll learn: Front end, Back end, Data & APIs"]);
  await expect(page.locator('[data-id="description"] .hyt-3d-front .hyt-card-desc')).toHaveText('About this course: Learn React, Redux, Node.js, MongoDB, GraphQL and TypeScript in one modern JavaScript curriculum.');
  await expect(page.locator('[data-id="title-only"] .hyt-3d-front .hyt-card-learning, [data-id="title-only"] .hyt-3d-front .hyt-card-desc')).toHaveCount(0);
  await expect(page.locator('[data-id="posting"] .hyt-3d-front .hyt-card-desc')).toHaveText('Sample internship description.');
});
