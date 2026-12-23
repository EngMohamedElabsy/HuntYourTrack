import { test, expect } from '@playwright/test';
import { waitForCountsIdle } from './count-settled';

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
  /* The catalogue is read as shards now (js/course-shard.js over data/course-shards/, named by
     data/catalogue-index.json), so the file these three pages used to ask for is not the read they
     make any more. The hold follows the read: the index for the two pages that draw a grid, and
     the shards themselves for the details page, which asks for the one course it is showing. */
  { path: '/pages/courses.html', hold: 'catalogue-index.json' },
  { path: '/pages/cv-match.html', hold: 'counts.json' },
  { path: '/pages/details.html', hold: 'catalogue-index.json' },
  /* a details page with a record in hand asks for that record's shard, and the bare page never
     does, so the shard read needs its own entry or the hold would assert nothing */
  { path: '/pages/details.html?type=course&id=1', hold: 'course-shards/' },
  { path: '/pages/employer.html', hold: 'opportunities.json' },
  { path: '/pages/explore.html', hold: 'catalogue-index.json' },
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
  /* The tab counts animate up from zero (js/count-up.js). This waits for the counting to stop
     so the snapshot below is of numbers at rest, without waiting for a figure that never gets
     one: the whole point here is a page whose data never lands. */
  await waitForCountsIdle(page);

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

/* The third assertion: a page with a list must either draw the list or say why it is empty.
 *
 * provider.html?id=coursera under a held providers.json drew "Courses in the catalog" and
 * "Internships & opportunities" as two headings with nothing under them and no sentence saying
 * why - a stranger on a slow connection cannot tell an empty catalogue from a broken page. A
 * spinner that never ends is not an answer either, so "searching" and "loading" do not count as
 * saying something: only a statement that explains the state does.
 *
 * Pages whose primary content is not a list (admin, cv-match, employer, onboarding, student,
 * roadmap, and the four that read no data) are not in this table: "draw the container" has no
 * meaning for a dashboard or a form.
 */
type Listed = { path: string; hold: string; container: string };

const LISTS: Listed[] = [
  { path: '/pages/courses.html', hold: 'courses-catalog.json', container: '#courses-results-grid' },
  { path: '/pages/explore.html', hold: 'courses-catalog.json', container: '#courses-results-grid' },
  { path: '/pages/jobs.html', hold: 'jobs-live.json', container: '#hyt-job-list' },
  { path: '/pages/details.html', hold: 'courses-catalog.json', container: '#details-root' },
  { path: '/pages/internships.html', hold: 'opportunities.json', container: '#opp-results-grid' },
  { path: '/pages/providers.html', hold: 'providers.json', container: '#hyt-prov-list' },
  { path: '/pages/provider.html?id=coursera', hold: 'providers.json', container: '#hyt-provider-courses' },
  { path: '/pages/search.html?q=python', hold: 'providers.json', container: '#search-results-root' },
];

for (const entry of LISTS) {
  test(`${entry.path} draws ${entry.container} or says why it is empty when data/${entry.hold} never resolves`, async ({ page }) => {
    test.skip(!WIDE(page), 'measured at 1440');
    await page.route(`**/data/${entry.hold}*`, () => { /* held open, never fulfilled */ });
    await page.goto(entry.path, { waitUntil: 'domcontentloaded', timeout: 20000 });

    const started = Date.now();
    let seen = { children: -1, statement: '' };
    while (Date.now() - started < 20000) {
      await page.waitForTimeout(1000);
      seen = await page.evaluate((selector) => {
        const TRUTH = /could not be loaded|could not be found|did not answer|cannot be loaded|failed to load|not available|no longer available|not in the (directory|catalog)|nothing (is )?(open|to show|matches)|no (courses?|providers?|postings?|internships?|results?|records?|matches)\b|reload the page|try again|needs an account/i;
        const PENDING = /searching|loading|reading|please wait/i;
        const visible = (el) => {
          const r = el.getBoundingClientRect();
          const s = getComputedStyle(el);
          return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
        };
        const box = document.querySelector(selector);
        /* A child that only says "Loading details..." is the page's placeholder, not a drawn row:
           details.html ships one inside #details-root, and counting it made this assertion pass on
           a page that had drawn nothing at all. A pending word is neither a draw nor a statement. */
        const drawn = box
          ? Array.from(box.children).filter((k) => !/^(loading|searching|reading)\b/i.test((k.textContent || '').trim())).length
          : -1;
        let statement = '';
        document.querySelectorAll('main *').forEach((el) => {
          if (statement || el.children.length > 0) return;
          const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
          if (!t || t.length > 160 || !visible(el)) return;
          if (TRUTH.test(t) && !PENDING.test(t)) statement = t.slice(0, 100);
        });
        return { children: drawn, statement };
      }, entry.container);
      if (seen.children > 0 || seen.statement) break;
    }

    expect(
      seen.children > 0 || !!seen.statement,
      `${entry.path} left ${entry.container} with ${seen.children} children and said nothing about why, while data/${entry.hold} was held open`
    ).toBe(true);
  });
}
