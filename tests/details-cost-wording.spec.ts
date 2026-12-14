import { test, expect } from '@playwright/test';

/* The price words on a details page are the row's own claim, and this is the guard that keeps them
   that way in a browser, not only in the formatter's unit test.

   details.html printed "Cost: free to audit" for every row carrying isFree, so 1,268 courses that
   are free outright - nothing to buy, no certificate to upgrade - were described to a reader as an
   audit of something paid. The page now asks labels.js, which answers from the row: "Free" on a
   platform whose own pages state its courses are free, "Free to audit" only where the free thing
   really is an audit of a paid course, "Paid" for a row derived as paid, and nothing at all when
   the row carries no verdict.

   The price is a fact tile in the block above, not a line in the side panel: the panel carried the
   same three facts a second time and no longer prints them for a course. The tile's label is
   "Pricing" and its value is the row's answer, so this spec reads the tile and the promise it was
   written for stands unchanged - the page says the price the row supports, never "Free to audit",
   and says nothing at all when it has no verdict.

   Three rows, one per answer. The ids are catalogue ids and are stable; if a row is ever dropped
   from the catalogue the spec should be pointed at another row of the same kind rather than
   deleted, because the point is the wording and every one of these rows is a way it can go wrong. */

const FREE_ROW = 'openlearn-dataset-openlearn-education-development-exploring-innovative-assessment-methods-content-section-overview';
const NO_VERDICT_ROW = 'coursera-l31la3mKEe-zFg7heHyXOQ';
const PAID_ROW = 'course-google-grow-01';

test.describe('the details page says the price the row supports', () => {
  test('a row on a platform that states free reads Free, never "Free to audit"', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));

    await page.goto('/pages/details.html?id=' + FREE_ROW);
    const root = page.locator('#details-root');
    const tile = root.locator('.syllabus-item').filter({ has: page.locator('small', { hasText: /^Pricing$/ }) });
    await expect(tile.first()).toBeVisible({ timeout: 20000 });
    await expect(tile.first().locator('strong')).toHaveText('Free');
    await expect(root).not.toContainText('Free to audit');
    await expect(root).not.toContainText('Cost:');
    expect(errors).toEqual([]);

    await page.screenshot({ path: 'test-results/details-cost-free.png' });
  });

  test('a row with no verdict prints no price at all', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));

    await page.goto('/pages/details.html?id=' + NO_VERDICT_ROW);
    const root = page.locator('#details-root');
    /* the block is there - the record states a platform and a language - and the price is not */
    await expect(root.locator('.syllabus-item').first()).toBeVisible({ timeout: 20000 });
    await expect(root.locator('.syllabus-item').filter({ has: page.locator('small', { hasText: /^Pricing$/ }) })).toHaveCount(0);
    await expect(root).not.toContainText('Free to audit');
    await expect(root).not.toContainText('Cost:');
    expect(errors).toEqual([]);

    await page.screenshot({ path: 'test-results/details-cost-no-verdict.png' });
  });

  test('a row derived as paid reads Paid', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));

    await page.goto('/pages/details.html?id=' + PAID_ROW);
    const root = page.locator('#details-root');
    const tile = root.locator('.syllabus-item').filter({ has: page.locator('small', { hasText: /^Pricing$/ }) });
    await expect(tile.first()).toBeVisible({ timeout: 20000 });
    await expect(tile.first().locator('strong')).toHaveText('Paid');
    await expect(root).not.toContainText('Free to audit');
    expect(errors).toEqual([]);
  });
});
