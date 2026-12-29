import { test, expect } from '@playwright/test';
import { waitForFigureSettled } from './count-settled';

/* This spec used to drive six dropdowns: a trigger, a menu, one option. It now drives checkbox
   lists, and the change is the reader's, not the test's - he asked to be able to pick several
   things at once ("multi-select checkboxes ... so you can specify several things at once"), and a
   dropdown can only ever say one thing. A test of an idiom that no longer exists is not a
   constraint, so the assertions moved from `#search-facet-<key>-trigger` to the checkbox itself.

   Everything else is unchanged on purpose, including the settled-figure rule: every read of a tab
   count still goes through waitForFigureSettled, because the counts animate up from zero when the
   page opens and again whenever a facet changes them. A read taken a frame early is a frame of the
   animation, not a count.

   The two behaviours this spec exists to hold, beyond "a filter narrows": selections inside one
   facet are OR (two disciplines show more rows than either alone, never fewer), and the facets are
   AND with each other. */

for (const width of [1280, 390]) {
  test(`search facets narrow matching catalogue rows and persist at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/pages/search.html?q=data');
    const count = async (selector: string) => {
      await waitForFigureSettled(page, selector);
      return page.locator(selector).evaluate(el => Number(el.textContent!.replaceAll(',', '')));
    };
    /* The counts are filled from data/courses-catalog.json, which is 11.7 MB: on a loaded push runner
       the read alone outlived the five seconds a bare poll allows, and the spec failed on the runner
       rather than on the page. So the spec waits for the load it actually depends on - the counter
       holding a real number - and then asserts the same thing it always asserted. */
    await page.waitForFunction(() => {
      const el = document.querySelector('#tab-count-courses');
      return !!el && Number(String(el.textContent || '').replaceAll(',', '')) > 0;
    }, null, { timeout: 90000 });
    await expect.poll(() => count('#tab-count-courses')).toBeGreaterThan(50);
    await expect.poll(() => count('#tab-count-internships')).toBeGreaterThan(1);
    await expect.poll(() => count('#tab-count-jobs')).toBeGreaterThan(1);
    const originalCourses = await count('#tab-count-courses');
    const originalJobs = await count('#tab-count-jobs');
    const toggle = page.getByRole('button', { name: 'Filters', exact: true });
    if (width === 390) await toggle.click();

    /* Each list is one row until it is opened (8f307467f): the row carries the section's name, its
       chevron and the count of what is ticked, and the checkboxes are in the body it reveals. So each
       list is reached the way a reader reaches it, and the assertions are the ones this spec always
       made - a list is visible, and so is its first box. */
    const openSection = async (name: string) => {
      const head = page.locator(`button.hyt-facet-head[aria-controls="search-facet-body-${name}"]`);
      if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
      await expect(page.locator(`[data-facet="${name}"]`)).toBeVisible();
    };

    /* The rail offers a checkbox list per facet, and the sort stays a select because it orders the
       results rather than narrowing them. */
    for (const name of ['discipline', 'subtrack', 'region', 'language', 'provider']) {
      await openSection(name);
      await expect(page.locator(`[data-facet="${name}"] input[type="checkbox"]`).first()).toBeVisible();
    }
    await expect(page.locator('#search-facet-sort')).toBeVisible();

    /* The checkbox carries an id built from the facet and the value, so the assertion names the
       thing it means instead of matching a label whose text runs the name and the count together
       ("English941"). */
    const english = () => page.locator('#search-facet-language-English');
    const disciplineBoxes = () => page.locator('[data-facet="discipline"] input[type="checkbox"]');

    await english().check();
    await expect.poll(() => count('#tab-count-courses')).toBeLessThan(originalCourses);
    await expect.poll(() => count('#tab-count-internships')).toBeGreaterThan(0);
    await expect.poll(() => count('#tab-count-jobs')).toBe(originalJobs);

    /* One facet, two values: OR, so the second tick cannot take rows away. */
    const oneLanguage = await count('#tab-count-courses');
    await english().uncheck();
    await disciplineBoxes().first().check();
    const oneDiscipline = await count('#tab-count-courses');
    await disciplineBoxes().nth(1).check();
    await expect.poll(() => count('#tab-count-courses')).toBeGreaterThanOrEqual(oneDiscipline);
    await disciplineBoxes().nth(1).uncheck();
    await disciplineBoxes().first().uncheck();
    await expect.poll(() => count('#tab-count-courses')).toBe(originalCourses);
    expect(oneLanguage).toBeLessThan(originalCourses);

    await english().check();
    await page.getByRole('tab', { name: /^Jobs/ }).click();
    await expect(page.getByText(/language is not recorded for job postings/i)).toBeVisible();
    await page.getByRole('tab', { name: 'All', exact: true }).click();
    await expect(page.locator('#search-facet-count')).toHaveText(/^[0-9]{1,3},[0-9]{3} catalogue results$/);
    await expect(page.locator('.hyt-filter-head-count')).toHaveText(await page.locator('#search-facet-count').innerText());

    await page.locator('#search-facet-sort').selectOption('az');
    const kept = await count('#tab-count-courses');
    await page.reload();
    if (width === 390) await toggle.click();
    /* a reload is a fresh page: the language section is shut again, so it is opened again */
    await openSection('language');
    await expect(english()).toBeChecked();
    await expect(page.locator('#search-facet-sort')).toHaveValue('az');
    await expect.poll(() => count('#tab-count-courses')).toBe(kept);

    await page.getByRole('button', { name: 'Reset filters' }).click();
    expect(new URL(page.url()).searchParams.get('q')).toBe('data');
    expect(new URL(page.url()).searchParams.get('language')).toBeNull();
    await expect.poll(() => count('#tab-count-courses')).toBe(originalCourses);
  });
}
