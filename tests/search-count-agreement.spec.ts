import { test, expect } from '@playwright/test';
import { waitForSearchDropdown, waitForSearchResults } from './search-results-ready';
import { waitForFigureSettled } from './count-settled';

/* One query prints its count on two surfaces, and they are computed by two pieces of code: the
   header dropdown counts what the catalogue page can page through, and the results page counts
   its own tabs. They agreed by luck rather than by construction, and a deployed build shipped
   where the count settled on a number neither surface could reach.

   This pins the two together for the same query: the Courses count the results page prints has to
   equal the Courses count the header dropdown prints. The tabs no longer add up to a printed All,
   because the All tab names no count - its old total added the providers tab, whose rows are the
   course rows again, so it counted the same rows twice while reading as "results" - and that
   removal is pinned in search-jobs.spec.ts instead. A query that matches nothing is in the list
   on purpose: the two surfaces have to agree on zero as well as on thousands.

   Both reads wait for their surface to have counted, and neither reads a placeholder. This spec
   failed twice in one night on heads that could not touch the results page, with "the results page
   counts 0 courses for python, the dropdown counted 207": the results root ships with
   <p id="hyt-search-booting">Searching…</p> inside it and the tab slots ship with "…", so the old
   wait - "the results root has content" - was satisfied by the page's own placeholder, and "…"
   reads as 0. See tests/search-results-ready.ts for the state that is waited on now. The assertion
   itself has not moved: a real disagreement still fails, with both numbers in the message. */

const QUERIES = ['data', 'python', 'zzzznotathing'];

const num = (text: string | null) => Number(String(text || '0').replace(/[^\d]/g, '') || 0);

async function dropdownCourseCount(page) {
  const dropdown = page.locator('#hyt-topbar-search-dropdown');
  await expect(dropdown).toBeVisible({ timeout: 30000 });
  const text = (await dropdown.textContent()) || '';
  const match = text.match(/Courses\s*\(([\d,]+)\)/i);
  // a query that matches nothing says so instead of printing a count; that is a zero, not a gap
  if (!match && /no matches/i.test(text)) return 0;
  expect(match, `the dropdown shows no Courses count: ${text.slice(0, 120)}`).not.toBeNull();
  return num(match ? match[1] : '0');
}

async function tabCount(page, tab: string) {
  const cell = page.locator(`#tab-count-${tab}`);
  await expect(cell).toBeAttached({ timeout: 30000 });
  /* The tab's number counts up from zero when the page opens (js/count-up.js), so the read waits
     for the figure to settle rather than taking whatever frame the assertion landed on. */
  await waitForFigureSettled(page, `#tab-count-${tab}`);
  return num(await cell.textContent());
}

for (const query of QUERIES) {
  test(`the dropdown count and the results tabs agree for "${query}"`, async ({ page }) => {
    // below 900px the header search is collapsed and the search lives in the mobile drawer, which
    // is a different entry point into the same counts; this spec drives the header box
    test.skip((page.viewportSize()?.width || 0) < 900, 'the header search is collapsed at this width');
    await page.goto('/pages/courses.html');

    const input = page.locator('#hyt-topbar-search-input');
    await expect(input).toBeVisible({ timeout: 30000 });
    await input.click();
    await input.fill(query);
    // the dropdown reads the provider index on the first keystroke and re-renders when it lands
    await waitForSearchDropdown(page, query);
    const dropdownCount = await dropdownCourseCount(page);

    await input.press('Enter');
    await expect(page).toHaveURL(/q=/, { timeout: 15000 });
    // the tabs start at "…" and are filled once the catalogue has been read and the query has run;
    // the placeholder is not a count, so the read waits for the page's own counted state
    await waitForSearchResults(page, query);

    const courses = await tabCount(page, 'courses');

    expect(courses, `the results page counts ${courses} courses for "${query}", the dropdown counted ${dropdownCount}`).toBe(dropdownCount);
  });
}

/* THE NUMBER IS THE LENGTH OF ITS ROWS, AND BOTH SURFACES READ THE ONE PRODUCER.
 *
 * The two assertions above pin the two printed numbers to each other, which is what a reader sees.
 * They cannot, by themselves, say where the number came from: two computations over two row sets
 * can agree for a year and disagree the moment a branch they never took is reached - a query that
 * names a provider matched the directory and no row, so the results page printed that provider's
 * courses while the header box printed nothing.
 *
 * So this one holds the number to its data. It asks the producer both surfaces now call
 * (window.HYT_SEARCH.courseAnswer) for the answer to a query, then adds a row that matches the
 * query and removes one that does, and requires the count to move by one each time. A constant, a
 * cached literal, or a count read from a different table than the rows being drawn fails here: none
 * of them can follow a row in or out. The page's own printed number is then required to be that
 * length, not a number that merely happens to equal it today.
 */
test('the Courses number is the length of the row set both surfaces print it for', async ({ page }) => {
  test.skip((page.viewportSize()?.width || 0) < 900, 'the header search is collapsed at this width');
  const query = 'python';
  await page.goto('/pages/courses.html');
  const input = page.locator('#hyt-topbar-search-input');
  await expect(input).toBeVisible({ timeout: 30000 });
  await input.click();
  await input.fill(query);
  await waitForSearchDropdown(page, query);
  const dropdownCount = await dropdownCourseCount(page);

  await input.press('Enter');
  await expect(page).toHaveURL(/q=/, { timeout: 15000 });
  await waitForSearchResults(page, query);
  const printed = await tabCount(page, 'courses');

  const measured = await page.evaluate((q) => {
    const w = window as any;
    const rows = w.HYT_CATALOG.getAllCourses();
    const options = { providers: [], variants: null, suggestion: null };
    const base = w.HYT_SEARCH.courseAnswer(rows, q, options);
    const matching = base.items[0];
    const grown = Object.assign({}, rows[0], {
      id: 'row-the-count-must-see',
      title: q + ' the count must see',
      provider: 'Nobody At All',
      track: '',
      skills: [],
      description: '',
    });
    const after = (list: any[]) => w.HYT_SEARCH.courseAnswer(list, q, options).items.length;
    return {
      base: base.items.length,
      via: base.via,
      added: after(rows.concat([grown])),
      removed: after(rows.filter((r: any) => r.id !== matching.id)),
      empty: w.HYT_SEARCH.courseAnswer(rows, 'zzzznotathing', options).items.length,
    };
  }, query);

  expect(measured.base, `"${query}" is answered from rows, not from a constant`).toBeGreaterThan(0);
  expect(measured.added, 'one matching row in moves the count up by one').toBe(measured.base + 1);
  expect(measured.removed, 'one matching row out moves the count down by one').toBe(measured.base - 1);
  expect(measured.empty, 'a query with no rows counts nothing').toBe(0);
  expect(printed, `the results page prints ${printed}, the producer counts ${measured.base}`).toBe(measured.base);
  expect(dropdownCount, `the dropdown prints ${dropdownCount}, the producer counts ${measured.base}`).toBe(measured.base);
});
