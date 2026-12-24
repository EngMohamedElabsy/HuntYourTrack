import { test, expect, Page } from '@playwright/test';
import { LITE_ORIGIN, registerStudent, signIn } from './support/sign-in';

/* The For you section either draws cards or says, in words, why it has none.
 *
 * An empty state that looks like a working section is the worst of both: the controls are there,
 * the tabs are there, and a student reads it as "my card was taken away". So this holds the two
 * empty sentences apart from each other and from the grid - a render failure cannot pass as
 * "nothing fits", and "nothing fits" cannot pass as "you have not filled your profile in".
 */

/* The suite's lite server, where the API lives (playwright.config.ts). The static host serves the
   files with nothing behind them, so a sign-up submitted there never left auth.html and every test
   here timed out on the wait below. And every goto back to the dashboard is absolute on that
   origin: Playwright resolves a relative one against the config's baseURL, which is the static
   host, where there is no session. */
const LITE = LITE_ORIGIN;

/* The account and the session come from the shared helpers (tests/support/sign-in.ts): this file
   kept its own copy of both, and a copy is a place the shape can drift - the twelve reds at
   91754951 were exactly that. What stays here is this spec's own subject: the two empty sentences
   and the grid they are told apart from. */
async function signUp(page: Page) {
  const made = await registerStudent(page.request, { name: 'For You Student' });
  expect(made.status, 'the account is registered against the lite API').toBe(201);
  await signIn(page, made.email, { password: made.password, landing: /\/pages\/student\.html/ });
  await page.waitForFunction(() => (window as any).HYT_FOR_YOU && (window as any).HYT_CATALOG
    && (window as any).HYT_CATALOG.catalogueLoaded && (window as any).HYT_CATALOG.catalogueLoaded(), null, { timeout: 60000 });
}

async function openForYou(page: Page, profile: Record<string, unknown> | null) {
  if (profile) {
    await page.evaluate((p) => (window as any).HYT_FOR_YOU.saveProfile(p), profile);
  }
  await page.goto(`${LITE}/pages/student.html#for-you`);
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
  /* with a profile the sentence names the track it does not fit; "Nothing here fits yet." is the
     sentence for a reader who has not filled anything in, and the test below holds them apart */
  await expect(none).toContainText('Nothing here fits your track yet.');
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

test('the internship basis line explains the split only when a posting from an employer is in the list', async ({ page }) => {
  /* Main's decision, 24 December: the line keeps the explanation of where the list comes from and
     drops the catalogue's own total, so it reads as one sentence with no counts in it. It is drawn
     only on the internships tab, against that list: the earlier version of this test read the line
     without ever opening the tab, so it read "" and reported the line missing. */
  await signUp(page);
  await openForYou(page, { targetRole: 'Data Analyst', skills: ['SQL', 'Python'] });
  const tab = page.locator('#hyt-fy-tab-internships');
  for (const key of ['courses', 'internships', 'jobs']) {
    const chip = page.locator(`#hyt-fy-tab-${key} .hyt-fy-tab-count`);
    await expect(chip).toBeVisible();
    await expect(chip).toHaveText(/^[\d,]+$/);
  }
  await tab.click();
  const basisEl = page.locator('#hyt-fy-internship-basis');
  await expect(basisEl).toHaveText('Internships that fit your track, from the catalogue and from an employer.');
  const basis = ((await basisEl.textContent()) || '').trim();
  expect(basis, 'the line names the sources and carries no count').not.toMatch(/\d/);
  /* and the tab never carries the catalogue's total */
  await expect(tab.locator('.hyt-fy-tab-total')).toHaveCount(0);
});

