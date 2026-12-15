import { test, expect } from '@playwright/test';

/* The Region facet names a gap, not a value.
 *
 * The catalogue stores "Other / not recorded" for 909 courses whose source recorded no region. That
 * string is a placeholder, not a place: it must not stand where a region belongs, in the filter or
 * on a card. The siblings on the same rail already read as gaps ("No faculty recorded", "No
 * sub-track recorded", "Not stated"), so this one does too: the option prints "No region recorded"
 * and keeps the stored value, which is what the filter matches rows on.
 *
 * The option is built by the courses page's own hydrateFacetSelects (frontend/pages/courses.html),
 * not by any script under js/: it reads the catalogue, buckets every row by placeOf(), and gives
 * the placeholder bucket an honest label. This spec holds the rendered option to that, so the rule
 * survives the next edit to that block.
 */

const PLACEHOLDER = 'Other / not recorded';
const ABSENCE = 'No region recorded';

test('the Region facet prints the absence label and keeps the stored value', async ({ page }) => {
  await page.goto('/pages/courses.html');

  /* the rail's selects are rebuilt from the catalogue once it has loaded, so wait for the Region
     list to be more than the six options the page ships in its markup */
  const options = page.locator('#filter-region option');
  await expect.poll(async () => options.count(), { timeout: 45000 }).toBeGreaterThan(6);

  /* the stored value is still a bucket: picking it still matches those 909 rows */
  const placeholderOption = page.locator(`#filter-region option[value="${PLACEHOLDER}"]`);
  await expect(placeholderOption, 'the placeholder is still a filterable bucket').toHaveCount(1);

  /* and what a reader sees is the gap, not the placeholder. The number beside it stays: it is
     still the number of courses picking it returns. */
  await expect(placeholderOption).toHaveText(new RegExp('^' + ABSENCE + ' \\(\\d[\\d,]*\\)$'));

  /* nothing on this rail prints the stored placeholder as a label */
  const labels = await options.allTextContents();
  expect(labels.filter((text) => /other\s*\/\s*not recorded/i.test(text)), 'no option reads as the placeholder').toEqual([]);

  /* and picking it narrows the list rather than emptying it: the bucket still holds rows. On a
     phone the rail draws its own menu over this select (data-hyt-menu), so the choice is made the
     way the menu makes it - set the select and fire its change, which is the handler the page
     listens to. */
  await page.evaluate((value) => {
    const el = document.getElementById('filter-region') as HTMLSelectElement;
    el.value = value;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, PLACEHOLDER);
  await expect.poll(async () => page.locator('#courses-results-grid .hyt-card, #courses-results-grid article').count(), { timeout: 30000 }).toBeGreaterThan(0);
});
