import { test, expect } from '@playwright/test';

/* details.html renders an empty state when the record does not resolve, then sets the
   document title for it. The not-found branch must not throw on the way out. */

test.describe('details empty state', () => {
  test('an id that does not resolve sets the title and does not throw', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));

    await page.goto('/pages/details.html?id=no-such-record-0001');

    await expect(page.locator('#details-root')).toContainText('not in the catalogue', { timeout: 20000 });
    await expect.poll(() => page.title(), { timeout: 20000 }).toContain('Not found');
    expect(errors).toEqual([]);
  });

  test('no id at all sets the title and does not throw', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));

    await page.goto('/pages/details.html');

    await expect(page.locator('#details-root')).toContainText('No course or internship is open', { timeout: 20000 });
    await expect.poll(() => page.title(), { timeout: 20000 }).toContain('Nothing open');
    expect(errors).toEqual([]);
  });
});
