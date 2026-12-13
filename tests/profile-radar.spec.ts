import { test, expect, Page } from '@playwright/test';

/* The profile's radar, on the For you panel: the track a reader is aiming at, and the skills they
 * have evidence of, on one view rather than a toggle between them.
 *
 * What these hold:
 *   - a track that records skills draws a shape, and the card says what the shape is a share of,
 *     because a share of a subset is only honest when the subset is named;
 *   - the evidence marks are counted from what the profile knows, and the sentence says how many of
 *     the axes that is;
 *   - a track whose courses record no skill says which thing is missing instead of drawing a shape
 *     that would read as a low score;
 *   - a profile with nothing yet says what to do rather than drawing an empty chart.
 */

async function signUp(page: Page) {
  const email = 'radar-' + Date.now() + '-' + Math.floor(Math.random() * 1e6) + '@example.com';
  await page.goto('/pages/auth.html?redirect=student');
  await page.locator('#btn-signup').click();
  await page.locator('#signup-name').fill('Radar Student');
  await page.locator('#signup-email').fill(email);
  await page.locator('#signup-password').fill('HuntYourTrack2026!');
  await page.locator('#signup-password-confirm').fill('HuntYourTrack2026!');
  await page.locator('#signup-role').selectOption('student');
  await page.locator('#signup-submit-btn').click();
  await page.waitForURL(/\/pages\/student\.html/, { timeout: 20000 });
  await page.waitForFunction(() => (window as any).HYT_FOR_YOU && (window as any).HYT_CATALOG
    && (window as any).HYT_CATALOG.getAllCourses().length > 0, null, { timeout: 60000 });
}

async function withProfile(page: Page, profile: Record<string, unknown>) {
  await page.evaluate((p) => (window as any).HYT_FOR_YOU.saveProfile(p), profile);
  await page.goto('/pages/student.html#for-you');
  await page.waitForFunction(() => (window as any).HYT_FOR_YOU && (window as any).HYT_CATALOG
    && (window as any).HYT_CATALOG.getAllCourses().length > 0, null, { timeout: 60000 });
  const host = page.locator('#hyt-fy-reader-courses');
  await host.waitFor({ state: 'visible', timeout: 20000 });
  return host;
}

test('a track that records skills draws its shape, and the card names the denominator', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1200 });
  await signUp(page);
  const host = await withProfile(page, { targetRole: 'Data Analyst', skills: ['SQL', 'Python', 'Excel', 'Power BI'] });

  await expect(host.locator('.hyt-fy-radar-box')).toBeVisible();
  await expect(host.locator('.hyt-fy-radar-labels span')).not.toHaveCount(0);
  await expect(host).toContainText(/The outline is the share of the [\d,]+ Data science courses that record a skill/);
  await expect(host).toContainText(/out of [\d,]+ courses in the track/);
  await expect(host).toContainText(/The track is the one your target role reads like/);
  await expect(host).toContainText(/You have evidence of \d+ of these \d+ skills/);

  const marks = await host.locator('.hyt-fy-radar-mark').count();
  const sentence = await host.innerText();
  const said = Number((/You have evidence of (\d+) of these/.exec(sentence) || [])[1] || -1);
  expect(marks, 'the marks on the chart are the skills the sentence counts').toBe(said);

  const overflow = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth
  }));
  expect(overflow.scroll, 'the chart does not push the page sideways at 1280').toBeLessThanOrEqual(overflow.client + 1);
});

test('a track whose courses record no skills says which thing is missing', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1200 });
  await signUp(page);
  const host = await withProfile(page, { targetRole: 'Design', skills: ['Figma'] });

  await expect(host).toContainText(/do not record skills yet/);
  await expect(host).toContainText(/Design courses, and none of them lists a skill/);
  await expect(host).toContainText(/gap in the catalogue, not a reading of you/);
  await expect(host.locator('.hyt-fy-radar-box')).toHaveCount(0);
});

test('a profile with nothing yet says what to do instead of drawing an empty chart', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1200 });
  await signUp(page);
  const host = await withProfile(page, { targetRole: '', skills: [] });

  await expect(host).toContainText(/Name the role you are aiming at and the skills you have/);
  await expect(host.locator('.hyt-fy-radar-box')).toHaveCount(0);
});

test('the radar counts the same saved courses the dashboard counts', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 });
  await signUp(page);
  const savedSkills = await page.evaluate(() => {
    const w = window as any;
    w.HYT_FOR_YOU.saveProfile({ targetRole: 'Data Analyst', skills: ['SQL'] });
    const courses = w.HYT_CATALOG.getAllCourses()
      .filter((c: any) => c.track === 'data-science' && Array.isArray(c.skills) && c.skills.length)
      .slice(0, 3);
    courses.forEach((c: any) => w.HYT_CATALOG.toggleFavorite('course', c.id));
    return courses.reduce((all: string[], c: any) => all.concat(c.skills.map((s: string) => String(s).toLowerCase())), []);
  });
  await page.goto('/pages/student.html#for-you');
  await page.waitForFunction(() => (window as any).HYT_CATALOG && (window as any).HYT_CATALOG.getAllCourses().length > 0,
    null, { timeout: 60000 });
  const host = page.locator('#hyt-fy-reader-courses');
  await host.waitFor({ state: 'visible', timeout: 20000 });
  /* the panel draws before the catalogue arrives on a cold load, so wait for the chart itself */
  await host.locator('.hyt-fy-radar-box').waitFor({ state: 'attached', timeout: 30000 });

  /* The dashboard's own figure for the same three courses, from the same saved ids. */
  await expect.poll(async () => (await page.locator('#kpi-saved-caption').innerText()).replace(/\s+/g, ' ').trim(),
    { timeout: 20000 }).toMatch(/3\s+courses?/i);

  /* Every axis the reader has evidence for is marked, and no other: the evidence is the profile's
   * own skills plus the skills on the courses the dashboard is counting. */
  const axes = (await host.locator('.hyt-fy-radar-labels span').allInnerTexts()).map((a) => a.trim().toLowerCase());
  const marked = await host.locator('.hyt-fy-radar-mark').count();
  const expected = axes.filter((a) => a === 'sql' || savedSkills.indexOf(a) >= 0).length;
  expect(marked, 'the marks are exactly the skills the saved courses and the profile carry').toBe(expected);
  await expect(host).toContainText(new RegExp('You have evidence of ' + expected + ' of these ' + axes.length));
});
