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

/* Put a profile on the account, then make the panel draw from it, and only then hand the reader
 * host back.
 *
 * Three waits, and each one is for a thing rather than for a timeout:
 *
 *   the write landed - the profile reads back with the role this call asked for. `saveProfile` is a
 *   no-op when the page does not yet know which account it is signed in as (`profileKey()` is empty
 *   until the session is resolved), so a test that wrote and walked away could be looking at a
 *   reader drawn from an empty profile and would wait out its timeout for a chart that was never
 *   asked for.
 *
 *   the catalogue arrived - the reader is drawn from it, and the radar needs its rows.
 *
 *   the panel drew from this profile - a goto to a hash on the page the browser is already on is a
 *   same-document navigation: the section is shown, but the panel it already built is not rebuilt.
 *   So the tab is pressed the way a person presses it, which is what redraws the reader. When the
 *   panel has not been built yet there is no tab to press and the mount that follows reads the
 *   profile this call just wrote, so both orders end with the reader drawn from this profile.
 */
async function withProfile(page: Page, profile: Record<string, unknown>) {
  await page.evaluate((p) => (window as any).HYT_FOR_YOU.saveProfile(p), profile);
  await page.waitForFunction((saved) => {
    const w = window as any;
    const p = w.HYT_FOR_YOU && w.HYT_FOR_YOU.profile();
    return !!p && String(p.targetRole || '') === String(saved);
  }, profile.targetRole, { timeout: 20000 });
  await page.goto('/pages/student.html#for-you');
  await page.waitForFunction(() => (window as any).HYT_FOR_YOU && (window as any).HYT_CATALOG
    && (window as any).HYT_CATALOG.getAllCourses().length > 0, null, { timeout: 60000 });
  await drawReader(page);
  const host = page.locator('#hyt-fy-reader-courses');
  await host.waitFor({ state: 'visible', timeout: 20000 });
  return host;
}

/* Redraw the reader from the profile in hand. The tab press is the product's own path
 * (selectTab -> renderTab), so the chart is built by the same code a reader's click builds it with,
 * not by a test-only hook. */
async function drawReader(page: Page) {
  const tab = page.locator('#hyt-fy-tab-courses');
  if (await tab.count()) {
    await tab.click();
    return;
  }
  await page.waitForSelector('#hyt-fy-tab-courses', { timeout: 20000 });
  await page.locator('#hyt-fy-tab-courses').click();
}

test('a track that records skills draws its shape, and the card names the denominator', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1200 });
  await signUp(page);
  const host = await withProfile(page, { targetRole: 'Data Analyst', skills: ['SQL', 'Python', 'Excel', 'Power BI'] });

  await expect(host.locator('.hyt-fy-radar-box')).toBeVisible();
  await expect(host.locator('.hyt-fy-radar-labels span')).not.toHaveCount(0);
  /* The caption was rewritten to one sentence that names the track and says how many of its
     courses record a skill: "The outline is the share of the N <track> courses in the track that
     record a skill, and M of them do." Asserted in that shape, so it fails if the old wording
     comes back. */
  await expect(host).toContainText(/The outline is the share of the [\d,]+ .+ courses in the track that record a skill, and [\d,]+ of them do\./);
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

test('a profile with nothing yet draws no chart, and no sentence about the chart it did not draw', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1200 });
  await signUp(page);
  const host = await withProfile(page, { targetRole: '', skills: [] });

  /* The heading and the sentence under it used to stand in for the chart: a title, then one line
     explaining what the chart would have shown. Both are gone - the block is not drawn when there
     is nothing to plot - so the assertion is that neither exists, not that the old words do. */
  await expect(host.locator('.hyt-fy-radar-head')).toHaveCount(0);
  await expect(host.locator('.hyt-fy-radar-box')).toHaveCount(0);

  /* And the other half, in the same test: the same page, once the profile names a role and skills,
     draws the block and its marks. Without this half a regression that stopped the radar drawing
     at all would leave this test green. */
  const drawn = await withProfile(page, { targetRole: 'Data Analyst', skills: ['SQL', 'Python', 'Excel', 'Power BI'] });
  await expect(drawn.locator('.hyt-fy-radar-head')).toHaveCount(1);
  await expect(drawn.locator('.hyt-fy-radar-box')).toBeVisible();
  expect(await drawn.locator('.hyt-fy-radar-mark').count(), 'the marks are drawn once the profile can be plotted')
    .toBeGreaterThan(0);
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
  /* the same three waits as withProfile: the saves and the profile landed, the catalogue arrived,
     and the panel was asked to draw from them - then the chart is a normal assertion, not a timeout
     that happens to be long enough today */
  await page.waitForFunction((want) => {
    const w = window as any;
    const p = w.HYT_FOR_YOU && w.HYT_FOR_YOU.profile();
    return !!p && String(p.targetRole || '') === String(want);
  }, 'Data Analyst', { timeout: 20000 });
  await page.goto('/pages/student.html#for-you');
  await page.waitForFunction(() => (window as any).HYT_CATALOG && (window as any).HYT_CATALOG.getAllCourses().length > 0,
    null, { timeout: 60000 });
  await drawReader(page);
  const host = page.locator('#hyt-fy-reader-courses');
  await host.waitFor({ state: 'visible', timeout: 20000 });
  await expect(host.locator('.hyt-fy-radar-box')).toBeVisible();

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
