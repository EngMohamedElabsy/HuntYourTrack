import { test, expect } from '@playwright/test';

/* A read that never resolves, held against every page that has one.
 *
 * This is the guard for the class the deployed-build audit found: pages/search.html drew
 * "Courses (207) · Internships (35) · Jobs (445) · Providers (83)" over an empty results area and
 * threw "Cannot access 'html' before initialization" whenever the provider index was still in
 * flight on the first pass. A fast machine never sees it, and neither does a uniformly slow one:
 * the page asks for providers.json while it parses and for the catalogue at DOMContentLoaded, so a
 * slow read still lands before the first search pass. Only a read that does not land at all puts
 * the page in the state the fault lives in. That is what these tests hold.
 *
 * What they assert is what is true under a held read, not more: no uncaught error, and no page
 * stating a non-zero count over a list it never drew. A page is allowed to be incomplete while a
 * read is outstanding - the counts are provisional and that is honest - so nothing here asserts a
 * page is fully populated.
 *
 * The table is the page inventory. Adding a page is one line; a page whose primary read is named
 * wrongly fails rather than passing quietly, because the route records whether the page ever asked
 * for the file.
 */

type Held = { path: string; hold: string };

/* Four pages read no data file at all (sign-in, profile, reset, splash) and have nothing to hold;
   they are not in the table because a hold on a file they never ask for would assert nothing. */
const PAGES: Held[] = [
  { path: '/pages/admin.html', hold: 'counts.json' },
  { path: '/pages/courses.html', hold: 'courses-catalog.json' },
  { path: '/pages/cv-match.html', hold: 'counts.json' },
  { path: '/pages/details.html', hold: 'courses-catalog.json' },
  { path: '/pages/employer.html', hold: 'opportunities.json' },
  { path: '/pages/explore.html', hold: 'courses-catalog.json' },
  { path: '/pages/internships.html', hold: 'opportunities.json' },
  { path: '/pages/jobs.html', hold: 'jobs-live.json' },
  { path: '/pages/onboarding.html', hold: 'provider-logos.json' },
  { path: '/pages/provider.html', hold: 'providers.json' },
  { path: '/pages/providers.html', hold: 'providers.json' },
  { path: '/pages/roadmap.html', hold: 'courses-catalog.json' },
  /* a query, not the bare page: with no q the page never enters the pass that throws, so the bare
     URL would hold a read the page does not consult and the test would pass without measuring */
  { path: '/pages/search.html?q=python', hold: 'providers.json' },
  { path: '/pages/student.html', hold: 'courses-catalog.json' },
];

const WIDE = (page) => (page.viewportSize()?.width || 0) >= 1200;

for (const entry of PAGES) {
  test(`${entry.path} throws nothing when data/${entry.hold} never resolves`, async ({ page }) => {
    test.skip(!WIDE(page), 'the page inventory runs at 1440');
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e.message || e).slice(0, 200)));
    let asked = 0;
    await page.route(`**/data/${entry.hold}*`, () => { asked += 1; /* held open, never fulfilled */ });
    await page.goto(entry.path, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.waitForTimeout(3000);
    expect(asked, `${entry.path} never asked for data/${entry.hold}, so holding it proved nothing - fix the table`)
      .toBeGreaterThan(0);
    expect(errors, `${entry.path} threw while data/${entry.hold} was held open: ${errors.join(' | ')}`).toEqual([]);
  });
}

/* The list-2 half, on the page the audit found it on: a number over nothing. */
test('the search page states no count over a list it never drew when the provider index never lands', async ({ page }) => {
  test.skip(!WIDE(page), 'measured at 1440');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e).slice(0, 200)));
  await page.route('**/data/providers.json*', () => { /* held open, never fulfilled */ });
  await page.goto('/pages/search.html?q=python', { waitUntil: 'domcontentloaded', timeout: 20000 });
  await page.waitForTimeout(3000);

  const state = await page.evaluate(() => {
    const root = document.getElementById('search-results-root');
    const items = root
      ? root.querySelectorAll('.hyt-unified-card, .hyt-job-card, .hyt-opp-card, .hyt-unified-grid > *').length
      : -1;
    const counts = Array.from(document.querySelectorAll('[id^="tab-count-"]')).map((el) => ({
      where: '#' + el.id,
      text: (el.textContent || '').trim(),
    }));
    return { items, counts, head: root ? (root.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60) : 'none' };
  });

  const stated = state.counts.filter((c) => Number(c.text.replace(/[^\d]/g, '') || 0) > 0);
  // if nothing was counted at all, the assertions below could pass on a page that never got going
  expect(stated.length, `the search page counted nothing while the provider index was held (${JSON.stringify(state.counts)}), so this guard would pass vacuously`)
    .toBeGreaterThan(0);
  expect(state.items, `the search page states ${JSON.stringify(stated)} over a list it never drew ("${state.head}")`)
    .toBeGreaterThan(0);
  expect(errors, `the search page threw while the provider index was held: ${errors.join(' | ')}`).toEqual([]);
});
