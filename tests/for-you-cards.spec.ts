import { test, expect, Page } from '@playwright/test';

/* The For you section either draws cards or says, in words, why it has none.
 *
 * An empty state that looks like a working section is the worst of both: the controls are there,
 * the tabs are there, and a student reads it as "my card was taken away". So this holds the two
 * empty sentences apart from each other and from the grid - a render failure cannot pass as
 * "nothing fits", and "nothing fits" cannot pass as "you have not filled your profile in".
 */

async function signUp(page: Page) {
  const email = 'foryou-' + Date.now() + '-' + Math.floor(Math.random() * 1e6) + '@example.com';
  await page.goto('/pages/auth.html?redirect=student');
  await page.locator('#btn-signup').click();
  await page.locator('#signup-name').fill('For You Student');
  await page.locator('#signup-email').fill(email);
  await page.locator('#signup-password').fill('HuntYourTrack2026!');
  await page.locator('#signup-password-confirm').fill('HuntYourTrack2026!');
  await page.locator('#signup-role').selectOption('student');
  await page.locator('#signup-submit-btn').click();
  await page.waitForURL(/\/pages\/student\.html/, { timeout: 20000 });
  await page.waitForFunction(() => (window as any).HYT_FOR_YOU && (window as any).HYT_CATALOG
    && (window as any).HYT_CATALOG.getAllCourses().length > 0, null, { timeout: 60000 });
}

async function openForYou(page: Page, profile: Record<string, unknown> | null) {
  if (profile) {
    await page.evaluate((p) => (window as any).HYT_FOR_YOU.saveProfile(p), profile);
  }
  await page.goto('/pages/student.html#for-you');
  await page.waitForFunction(() => (window as any).HYT_CATALOG
    && (window as any).HYT_CATALOG.getAllCourses().length > 0, null, { timeout: 60000 });
  const grid = page.locator('#hyt-fy-grid-courses');
  await grid.waitFor({ state: 'visible', timeout: 20000 });
  await expect.poll(async () => grid.locator('> *').count(), { timeout: 30000 }).toBeGreaterThan(0);
  return grid;
}

test('a profile that fits draws cards, and the count says how many fit', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await signUp(page);
  const grid = await openForYou(page, { targetRole: 'Data Analyst', skills: ['SQL', 'Python'] });

  await expect(grid.locator('.hyt-fy-empty')).toHaveCount(0);
  await expect(grid.locator('> *')).toHaveCount(12);
  await expect(page.locator('#hyt-fy-count-courses')).toHaveText(/Showing 1–12 of [\d,]+ that fit you/);
});

test('no profile says what to fill in, and is not the same sentence as nothing fitting', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await signUp(page);
  const empty = await openForYou(page, null);
  await expect(empty).toContainText('Nothing can fit yet.');
  /* the faculty is one of the answers, and the only one an account can give without writing
     anything, so the sentence names it: the matcher reads it (js/for-you.js buildContext) */
  await expect(empty).toContainText('Set a target role, add a few skills, set your faculty in Settings, or drop a CV');
  const noProfileSentence = (await empty.innerText()).replace(/\s+/g, ' ').trim();

  await page.evaluate(() => (window as any).HYT_FOR_YOU.saveProfile({ targetRole: 'zzz qqq', skills: ['zzzqqq'] }));
  /* a reload, not a goto to the URL it is already on: the same URL with the same hash does not
     re-read the page, and the grid kept the sentence it was drawn with */
  await page.reload();
  await page.waitForFunction(() => (window as any).HYT_CATALOG
    && (window as any).HYT_CATALOG.getAllCourses().length > 0, null, { timeout: 60000 });
  const none = page.locator('#hyt-fy-grid-courses');
  await expect.poll(async () => none.locator('> *').count(), { timeout: 30000 }).toBeGreaterThan(0);
  await expect(none).toContainText('Nothing here fits yet.');
  const noMatchSentence = (await none.innerText()).replace(/\s+/g, ' ').trim();

  expect(noMatchSentence, 'a profile with no matches must not read like a profile that was never filled in')
    .not.toBe(noProfileSentence);
});

test('the same holds at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signUp(page);
  const grid = await openForYou(page, { targetRole: 'Data Analyst', skills: ['SQL', 'Python'] });
  await expect(grid.locator('> *')).toHaveCount(12);
  const overflow = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth
  }));
  expect(overflow.scroll, 'the section does not push the page sideways').toBeLessThanOrEqual(overflow.client + 1);
});

test('the internship total names both sources when employer postings are included', async ({ page }) => {
  let catalogueRows = 0;
  await page.route('**/data/opportunities.json*', async (route) => {
    const response = await route.fetch();
    const rows = await response.json();
    catalogueRows = rows.filter((row: any) => row && row.source !== 'employer').length;
    await route.fulfill({ response, json: [
      ...rows.filter((row: any) => row && row.source !== 'employer'),
      { ...rows[0], id: 'test-employer-posting', source: 'employer' },
    ] });
  });
  await signUp(page);
  await openForYou(page, { targetRole: 'Data Analyst', skills: ['SQL', 'Python'] });
  const tab = page.locator('#hyt-fy-tab-internships');
  for (const key of ['courses', 'internships', 'jobs']) {
    const chip = page.locator(`#hyt-fy-tab-${key} .hyt-fy-tab-count`);
    await expect(chip).toBeVisible();
    await expect(chip).toHaveText(/^[\d,]+$/);
  }
  await expect(page.locator('#hyt-fy-internship-basis')).toContainText('posted by an employer');
  await expect(tab.locator('.hyt-fy-tab-total')).toHaveText(`of ${(catalogueRows + 1).toLocaleString('en-US')}`);
  await expect(page.locator('#hyt-fy-internship-basis')).toHaveText(
    `Internships: ${catalogueRows.toLocaleString('en-US')} from the catalogue + 1 posted by an employer.`
  );

});
