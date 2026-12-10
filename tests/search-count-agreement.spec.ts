import { test, expect } from '@playwright/test';

/* One query prints its count on two surfaces, and they are computed by two pieces of code: the
   header dropdown counts what the catalogue page can page through, and the results page counts
   its own tabs. They agreed by luck rather than by construction, and a deployed build shipped
   where the count settled on a number neither surface could reach.

   This pins the two together for the same query, and pins the results page's own arithmetic: the
   Courses, Internships, Jobs and Providers tabs have to add up to All. A query that matches
   nothing is in the list on purpose - the tabs have to agree on zero as well as on thousands. */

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
    // the tabs start at 0 and are filled once the catalogue has loaded and the query has run; the
    // results root is the thing that appears when that has happened, empty state included
    await page.waitForFunction(
      () => {
        const root = document.getElementById('search-results-root');
        return !!root && root.innerHTML.trim().length > 0;
      },
      undefined,
      { timeout: 60000 }
    );

    const courses = await tabCount(page, 'courses');
    const internships = await tabCount(page, 'internships');
    const jobs = await tabCount(page, 'jobs');
    const orgs = await tabCount(page, 'orgs');
    const all = await tabCount(page, 'all');

    expect(courses, `the results page counts ${courses} courses for "${query}", the dropdown counted ${dropdownCount}`).toBe(dropdownCount);
    expect(courses + internships + jobs + orgs, `the four tabs do not add up to All (${all}) for "${query}"`).toBe(all);
  });
}
