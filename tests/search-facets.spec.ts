import { test, expect } from '@playwright/test';
import { waitForFigureSettled } from './count-settled';

for (const width of [1280, 390]) {
  test(`search facets narrow matching catalogue rows and persist at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/pages/search.html?q=data');
    /* Every read of a tab count waits for that figure to settle first. The counts animate up from
       zero when the page opens and again when a facet changes the number (js/count-up.js), so a
       read taken a frame early is a frame of the animation, not the count: this spec used to
       compare a settled 894 against an `originalCourses` of 794 that was still climbing. */
    const count = async (selector: string) => {
      await waitForFigureSettled(page, selector);
      return page.locator(selector).evaluate(el => Number(el.textContent!.replaceAll(',', '')));
    };
    await expect.poll(() => count('#tab-count-courses')).toBeGreaterThan(50);
    await expect.poll(() => count('#tab-count-internships')).toBeGreaterThan(1);
    await expect.poll(() => count('#tab-count-jobs')).toBeGreaterThan(1);
    const originalCourses = await count('#tab-count-courses');
    const originalJobs = await count('#tab-count-jobs');
    const toggle = page.getByRole('button', { name: 'Filters', exact: true });
    if (width === 390) await toggle.click();
    for (const name of ['discipline', 'subtrack', 'region', 'language', 'provider', 'sort']) {
      await expect(page.locator(`#search-facet-${name}-trigger`)).toBeVisible();
    }
    const choose = async (field: string, option: RegExp) => {
      const trigger = page.locator(`#search-facet-${field}-trigger`);
      await trigger.click();
      await page.locator(`#${await trigger.getAttribute('aria-controls')}`).getByRole('option', { name: option }).click();
    };
    await choose('language', /^English \(/);
    await expect.poll(() => count('#tab-count-courses')).toBeLessThan(originalCourses);
    await expect.poll(() => count('#tab-count-internships')).toBeGreaterThan(0);
    await expect.poll(() => count('#tab-count-jobs')).toBe(originalJobs);
    await page.getByRole('tab', { name: /^Jobs/ }).click();
    await expect(page.getByText(/language is not recorded for job postings/i)).toBeVisible();
    await page.getByRole('tab', { name: 'All', exact: true }).click();
    await expect(page.locator('#search-facet-count')).toHaveText(/^[0-9]{1,3},[0-9]{3} catalogue results$/);
    await expect(page.locator('.hyt-filter-head-count')).toHaveText(await page.locator('#search-facet-count').innerText());
    await choose('sort', /Alphabetical/);
    const kept = await count('#tab-count-courses');
    await page.reload();
    if (width === 390) await toggle.click();
    await expect(page.locator('#search-facet-language')).toHaveValue('English');
    await expect(page.locator('#search-facet-sort')).toHaveValue('az');
    await expect.poll(() => count('#tab-count-courses')).toBe(kept);
    await page.getByRole('button', { name: 'Reset filters' }).click();
    expect(new URL(page.url()).searchParams.get('q')).toBe('data');
    expect(new URL(page.url()).searchParams.get('language')).toBeNull();
    await expect.poll(() => count('#tab-count-courses')).toBe(originalCourses);
  });
}
