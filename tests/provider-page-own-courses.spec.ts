import { test, expect, type Page } from '@playwright/test';

/* The provider seat's own page is the page he opens in front of someone, and it contradicted
   itself: the fact strip printed "COURSES IN THE CATALOG 337" and the section head printed
   "337 courses", and no course group was drawn under either of them.

   The mechanism was not the data. renderOwnPage fills the grid from /provider/courses and never
   set KIND_COUNTS.courses, and paintKinds() hides every kind whose count is zero - it is called
   as each of the other kinds is counted, and renderProviderOpportunities calls it on this page
   too. So the rows were in the document the whole time, inside a section carrying [hidden], and
   the page ended under the fact strip.

   The assertion is the one a reader makes: with the seat signed in on its own address, the
   courses group is drawn, it holds cards, and the number over it is the number in the fact strip.
   It fails on the commit before the fix, where the section is hidden.

   The lite server is the one playwright.config.ts boots, and ?api= points the page at it, which
   is how a page turns the API on for a loopback origin (frontend/js/api-config.js). */

const LITE = 'http://127.0.0.1:4322';
const SEAT = { email: 'provider@huntyourtrack.local', password: 'HuntYourTrack2026!' };
const OWN_SLUG = 'coursera';

async function signedInAsTheProviderSeat(page: Page) {
  const login = await page.request.post(LITE + '/api/v1/auth/login', { data: SEAT });
  expect(login.ok(), 'the lite server signed the provider seat in').toBe(true);
  const { token } = await login.json();
  expect(token, 'the seat has a session token').toBeTruthy();
  await page.context().addInitScript((t) => {
    try { localStorage.setItem('hyt_token', t); } catch (err) {}
  }, token);
}

function readOwnPage(page: Page) {
  return page.evaluate(() => {
    const facts = Array.from(document.querySelectorAll('#hyt-provider-facts .hyt-prov-fact')).map((f) => ({
      label: (f.querySelector('dt')?.textContent || '').trim(),
      value: (f.querySelector('dd')?.textContent || '').trim(),
    }));
    const coursesFact = facts.find((f) => /courses in the catalog/i.test(f.label));
    const section = document.querySelector('section[data-prov-kind="courses"]') as HTMLElement | null;
    return {
      band: (document.getElementById('hyt-provider-account')?.innerText || '').replace(/\s+/g, ' ').trim(),
      stripCourses: Number((coursesFact?.value.match(/^([\d,]+)/) || [])[1]?.replace(/,/g, '')),
      head: (document.getElementById('hyt-provider-courses-count')?.textContent || '').trim(),
      sectionHidden: section ? section.hidden : null,
      cards: document.querySelectorAll('#hyt-provider-courses .hyt-unified-card').length,
      grid: (document.getElementById('hyt-provider-courses')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120),
    };
  });
}

test('the provider seat sees its own courses group, and the number over it is the fact strip\'s', async ({ page }) => {
  await signedInAsTheProviderSeat(page);
  await page.goto('/pages/provider.html?id=' + OWN_SLUG + '&api=' + encodeURIComponent(LITE));

  /* The page asks /provider/me for the facts, /provider/courses for the rows, and the opportunities
     and jobs files for the other kinds. paintKinds() runs as each of those lands and hides every
     kind whose count is zero, so the settled state is the one to assert: the rows drawn AND the
     opportunities file landed, which is the paint that used to hide the group. Reading it earlier
     would measure a page that has not finished deciding what to show. */
  await expect
    .poll(async () => (await readOwnPage(page)).cards, { timeout: 30000, message: 'the seat\'s own courses are drawn' })
    .toBeGreaterThan(0);
  await expect
    .poll(async () => page.evaluate(() => (document.getElementById('hyt-provider-opps')?.textContent || '').trim().length), { timeout: 30000, message: 'the opportunities group has been painted' })
    .toBeGreaterThan(0);

  const own = await readOwnPage(page);
  /* this is the seat's own page, not the public record it falls back to: the band names the
     account, and the fault lived only on this path */
  expect(own.band).toContain('provider account');
  expect(own.band).toContain('Signed in as');

  /* the fault: the rows were there and the section that holds them was hidden */
  expect(own.sectionHidden, 'the courses group is drawn under the fact strip').toBe(false);
  await expect(page.locator('section[data-prov-kind="courses"]')).toBeVisible();
  await expect(page.locator('#hyt-provider-courses .hyt-unified-card').first()).toBeVisible();

  /* and the page does not say two different things about the same number */
  expect(own.stripCourses, 'the fact strip records the seat\'s courses').toBeGreaterThan(0);
  expect(Number((own.head.match(/^([\d,]+)/) || [])[1]?.replace(/,/g, '')), 'the number over the group is the fact strip\'s').toBe(own.stripCourses);
});

/* The internships group's sentence names what the provider publishes, and the own page handed it an
   empty course list: "It carries neither courses nor internships yet" for a provider whose fact
   strip says 337. The group is hidden while it has no internships, which is how a wrong sentence
   sat in the document unseen. The sentence is read here in the DOM whether or not the group is
   drawn, because the rule is that the page never holds a sentence it cannot stand behind. */
test('the seat\'s own page does not claim a provider with courses carries none', async ({ page }) => {
  await signedInAsTheProviderSeat(page);
  await page.goto('/pages/provider.html?id=' + OWN_SLUG + '&api=' + encodeURIComponent(LITE));

  /* the opportunities file lands after /provider/me; the sentence is written when it does */
  await expect
    .poll(async () => page.evaluate(() => (document.getElementById('hyt-provider-opps')?.textContent || '').replace(/\s+/g, ' ').trim()), { timeout: 30000, message: 'the internships group says something' })
    .toContain('carries no internships');

  const said = await page.evaluate(() => ({
    opps: (document.getElementById('hyt-provider-opps')?.textContent || '').replace(/\s+/g, ' ').trim(),
    strip: Number((document.querySelector('#hyt-provider-facts .hyt-prov-fact dd')?.textContent || '').replace(/,/g, '')),
    courses: Number(((document.querySelectorAll('#hyt-provider-facts .hyt-prov-fact dd')[4]?.textContent) || '').replace(/[^\d]/g, '')),
  }));
  expect(said.opps, 'the sentence does not deny the courses the page is holding').not.toContain('neither courses nor internships');
  expect(said.courses, 'the seat\'s provider has courses to name').toBeGreaterThan(0);
  // the page prints the count the way a reader reads it, so a provider with four figures carries a
  // comma and String(3560) no longer matches it
  expect(said.opps, 'and the sentence names that number').toContain(said.courses.toLocaleString('en-US'));
});

/* A read of the seat's own courses that fails used to write its sentence into the same section the
   kinds bar hides when it holds no rows, so the failure was unreachable: the seat saw the fact strip
   and nothing under it. The failure is the content of that section now, and the count line above it
   is emptied rather than left printing a number over a box the page could not fill. */
test('a failed read of the seat\'s own courses says so instead of showing nothing', async ({ page }) => {
  await signedInAsTheProviderSeat(page);
  await page.route('**/api/v1/provider/courses*', (route) => route.fulfill({
    status: 500,
    contentType: 'application/json',
    body: JSON.stringify({ error: 'The catalogue could not be read just now.' }),
  }));
  await page.goto('/pages/provider.html?id=' + OWN_SLUG + '&api=' + encodeURIComponent(LITE));

  /* the failure lands with the courses read, but the section is hidden by the paint that follows the
     other files, so the settled state is what is asserted */
  await expect
    .poll(async () => page.evaluate(() => (document.getElementById('hyt-provider-opps')?.textContent || '').trim().length), { timeout: 30000, message: 'the kinds have been painted' })
    .toBeGreaterThan(0);
  await expect(page.locator('section[data-prov-kind="courses"]')).toBeVisible();
  await expect(page.locator('#hyt-provider-courses')).toContainText('could not be read');
  await expect(page.locator('#hyt-provider-courses-count'), 'no number over a box the page could not fill').toHaveText('');
});
