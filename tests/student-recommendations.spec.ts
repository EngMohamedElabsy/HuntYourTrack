import { test, expect } from '@playwright/test';

/* "Recommended For Your Track" used to be the first four courses in catalogue order and the
 * first two opportunities, printed under a heading that told the student the site had chosen
 * them for them: the same six cards for every account on the site.
 *
 * These tests hold the two things that make the card honest, and they fail if the old shape
 * comes back:
 *   - with no profile, no faculty and no saves it shows nothing and says it knows nothing;
 *   - with a profile it shows cards the matcher chose, each carrying the reason it is there;
 *   - two different profiles do not get the same cards, and neither gets catalogue order.
 *
 * A catalogue-order fallback cannot pass all three: it would fill the empty card in the first
 * test, and its cards carry no reason in the second.
 */

const SIGNUP = {
  name: 'Recommendation Student',
  email: 'recommendations@example.com',
  password: 'HuntYourTrack2026!'
};

async function signUp(page: import('@playwright/test').Page) {
  await page.goto('/pages/auth.html');
  await page.locator('#btn-signup').click();
  await page.locator('#signup-name').fill(SIGNUP.name);
  await page.locator('#signup-email').fill(SIGNUP.email);
  await page.locator('#signup-password').fill(SIGNUP.password);
  await page.locator('#signup-role').selectOption('student');
  await page.locator('#signup-submit-btn').click();
  await page.waitForURL(/\/pages\/student\.html/, { timeout: 20000 });
  await page.waitForFunction(() => window.HYT_FOR_YOU && window.HYT_CATALOG
    && window.HYT_CATALOG.getAllCourses && window.HYT_CATALOG.getAllCourses().length > 0, null, { timeout: 60000 });
}

async function setProfile(page: import('@playwright/test').Page, profile: { targetRole: string; skills: string[] }) {
  await page.evaluate((p) => window.HYT_FOR_YOU.saveProfile(p), profile);
  await page.reload();
  await page.waitForFunction(() => window.HYT_FOR_YOU && window.HYT_CATALOG
    && window.HYT_CATALOG.getAllCourses && window.HYT_CATALOG.getAllCourses().length > 0, null, { timeout: 60000 });
  await page.waitForTimeout(400);
}

async function recommended(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const items = Array.from(document.querySelectorAll('#student-recommended-grid .hyt-rec-item'));
    return {
      count: items.length,
      titles: items.map((el) => {
        const h = el.querySelector('.hyt-card-title, h2, h3');
        return h ? (h.textContent || '').trim() : '';
      }),
      reasons: items.map((el) => el.getAttribute('data-rec-why') || ''),
      basis: (document.getElementById('student-recommended-basis') || {}).textContent || ''
    };
  });
}

test('with nothing known about the student the card shows nothing and says so', async ({ page }) => {
  await signUp(page);
  const out = await recommended(page);
  expect(out.count, 'no card may be printed from catalogue order').toBe(0);
  expect(out.basis.toLowerCase()).toContain('knows nothing');
  expect(out.basis.toLowerCase()).not.toContain('picked for you');
});

test('a profile produces cards the matcher chose, each with its reason, and not catalogue order', async ({ page }) => {
  await signUp(page);
  await setProfile(page, { targetRole: 'machine learning engineer', skills: ['Python', 'Machine Learning', 'Docker'] });
  const out = await recommended(page);
  expect(out.count).toBeGreaterThan(0);
  expect(out.basis.toLowerCase()).toContain('picked for you');
  out.reasons.forEach((r) => expect(r.trim().length, 'every card says why it is here').toBeGreaterThan(0));

  /* No two cards are one course under two numbers: a series collapses to its best-fitting
     member, so "Part 1" and "Part 4" of the same title cannot both take a slot. */
  const seriesKeys = out.titles.map((t) => t.toLowerCase()
    .replace(/(?:^|[\s,:;-])(?:part|pt\.?|volume|vol\.?|module|week|lesson|episode|chapter)\s*\.?\s*\d+\b[\s\S]*$/i, '')
    .replace(/[,\-\u2013\u2014:;.\s]+$/, '')
    .trim());
  expect(new Set(seriesKeys).size, 'two cards from the same course series: ' + JSON.stringify(out.titles)).toBe(out.titles.length);

  const catalogueFirstFour = await page.evaluate(() => (window.HYT_CATALOG.getAllCourses() || [])
    .filter((c) => c && !c.compact)
    .slice(0, 4)
    .map((c) => String(c.title || '').trim()));
  expect(out.titles.slice().sort()).not.toEqual(catalogueFirstFour.slice().sort());
});

test('two students with different profiles do not get the same recommendations', async ({ page }) => {
  await signUp(page);
  await setProfile(page, { targetRole: 'machine learning engineer', skills: ['Python', 'Machine Learning'] });
  const first = (await recommended(page)).titles;

  await setProfile(page, { targetRole: 'cybersecurity analyst', skills: ['Linux', 'Networking', 'Security'] });
  const second = (await recommended(page)).titles;

  expect(first.length).toBeGreaterThan(0);
  expect(second.length).toBeGreaterThan(0);
  expect(second.slice().sort()).not.toEqual(first.slice().sort());
});
