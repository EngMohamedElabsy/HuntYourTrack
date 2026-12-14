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

  /* the page asks /provider/me for the facts, then /provider/courses for the rows; the group
     settles when that second read lands, so the settled state is polled for rather than read once */
  await expect
    .poll(async () => (await readOwnPage(page)).cards, { timeout: 30000, message: 'the seat\'s own courses are drawn' })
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
