import { test, expect } from '@playwright/test';

/* One query prints its count on two surfaces, and they are computed by two pieces of code: the
   header dropdown counts what the catalogue page can page through, and the results page counts
   its own tabs. They agreed by luck rather than by construction, and a deployed build shipped
   where the count settled on a number neither surface could reach.

   This pins the two together for the same query: the Courses count the results page prints has to
   equal the Courses count the header dropdown prints. The tabs no longer add up to a printed All,
   because the All tab names no count - its old total added the providers tab, whose rows are the
   course rows again, so it counted the same rows twice while reading as "results" - and that
   removal is pinned in search-jobs.spec.ts instead. A query that matches nothing is in the list
   on purpose: the two surfaces have to agree on zero as well as on thousands. */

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

/* The cell exists from the first frame and holds an ellipsis until the query has run, so being
   attached proves nothing and num() reads that ellipsis as zero. This used to be the whole wait,
   which made the assertion measure how fast the counts filled rather than whether the two surfaces
   agree: one run in eighteen read "0" against a dropdown that had counted 934. Wait for the cell to
   hold digits instead - the placeholder never does, and a genuine zero does. */
async function tabCount(page, tab: string) {
  const cell = page.locator(`#tab-count-${tab}`);
  await expect(cell).toHaveText(/^[\d,]+$/, { timeout: 60000 });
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
    const dropdownCount = await dropdownCourseCount(page);

    await input.press('Enter');
    await expect(page).toHaveURL(/q=/, { timeout: 15000 });
    /* The results root is not a readiness signal: it ships with a "Searching..." paragraph inside
       it, so "the root has content" is true before the query has run. tabCount() is what waits for
       the counts, by requiring the cell to hold digits rather than its placeholder. */
    const courses = await tabCount(page, 'courses');

    expect(courses, `the results page counts ${courses} courses for "${query}", the dropdown counted ${dropdownCount}`).toBe(dropdownCount);
  });
}
