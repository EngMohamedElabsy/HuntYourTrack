import { test, expect } from '@playwright/test';

const CATALOGUES = [
  '/pages/courses.html',
  '/pages/internships.html',
  '/pages/jobs.html',
  '/pages/providers.html',
];
const WIDTHS = [1280, 1440, 1920];

/* The rail is a button's panel now, at every width (filter-rail.css): on a first visit it is
   closed, and the button that opens it is drawn at 375 as it is at 1920. So the column is opened
   here before it is measured, and the two tests below are the two halves of that: the button does
   the opening, and the opened column is one column that fits. */
const toggle = (page: import('@playwright/test').Page) => page.locator('.hyt-filters-toggle').first();

async function openRail(page: import('@playwright/test').Page) {
  const button = toggle(page);
  await expect(button, 'the catalogue draws its filter button').toBeVisible();
  if (await button.getAttribute('aria-expanded') !== 'true') {
    await button.click();
  }
  await expect(button).toHaveAttribute('aria-expanded', 'true');
}

for (const path of CATALOGUES) {
  test(`filter rail has no horizontal overflow on ${path} at desktop widths`, async ({ page }) => {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      await openRail(page);
      const rail = page.locator('main.explore-shell > .hyt-filter-toolbar');
      await expect(rail).toBeVisible();
      /* One rail row is deliberately hidden (its face is the chip row above the grid), so the wait
       names the first trigger that is actually on screen. */
      await expect(page.locator('.hyt-menu-trigger:visible').first()).toBeVisible({ timeout: 20000 });

      const measurement = await rail.evaluate((el) => ({
        clientWidth: el.clientWidth,
        scrollWidth: el.scrollWidth,
        overflowX: getComputedStyle(el).overflowX,
        flexWrap: getComputedStyle(el).flexWrap,
      }));
      console.log(`${path} ${width}px: rail clientWidth=${measurement.clientWidth}, scrollWidth=${measurement.scrollWidth}, overflowX=${measurement.overflowX}, flexWrap=${measurement.flexWrap}`);
      expect(measurement.scrollWidth, `${path} at ${width}px: ${JSON.stringify(measurement)}`)
        .toBeLessThanOrEqual(measurement.clientWidth);
      expect(measurement.flexWrap, `${path} at ${width}px: desktop rail must stay one column`)
        .toBe('nowrap');
      expect(measurement.overflowX, `${path} at ${width}px`)
        .toBe('hidden');
    }
  });
}

/* His words, 22 December: the filter is on the right on a PC, and the button shows it as a list;
   on a phone the same button opens and closes it. What this pins is the mechanism on both sides of
   the breakpoint, on all four catalogue pages - closed on arrival, one press open, one press
   closed - and the one placement the PC side is named for: the opened rail is the right-hand
   column, with the results to its left. */
const BUTTON_CASES: { path: string; width: number }[] = [];
for (const path of CATALOGUES) {
  BUTTON_CASES.push({ path, width: 1440 }, { path, width: 375 });
}
/* The band between the phone fold and the desktop breakpoint: the column fits from 900 up, so the
   open panel takes it there too and the results keep their own controls. */
BUTTON_CASES.push({ path: '/pages/courses.html', width: 1024 });

for (const { path, width } of BUTTON_CASES) {
  test(`the rail is one button until it is pressed on ${path} at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(path);

    const button = toggle(page);
    const rail = page.locator('main.explore-shell > .hyt-filter-toolbar');
    await expect(button, 'the button is drawn at this width').toBeVisible();
    await expect(button, 'a first visit arrives folded').toHaveAttribute('aria-expanded', 'false');
    await expect(rail, 'and the panel is not on the page').toBeHidden();

    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(rail, 'the press opens the panel').toBeVisible();

    if (width >= 900) {
      const box = await rail.boundingBox();
      const results = await page.locator('main.explore-shell > section:last-of-type').boundingBox();
      expect(box, 'the rail has a box').not.toBeNull();
      expect(results, 'the results column has a box').not.toBeNull();
      expect(box!.x, `the open rail is the right-hand column, not a block above the list: ${JSON.stringify({ rail: box, results })}`)
        .toBeGreaterThan(results!.x + results!.width - 1);
      expect(Math.round(box!.width), 'and it is the rail width the four pages share').toBe(268);
    }

    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(rail, 'and the second press puts it away again').toBeHidden();
  });
}

test('a reader who leaves the rail open on a PC finds it open on the next page', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/pages/courses.html');
  await openRail(page);
  await page.goto('/pages/jobs.html');
  await expect(toggle(page), 'the choice is the reader\'s, so it is kept').toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('main.explore-shell > .hyt-filter-toolbar')).toBeVisible();

  /* And it is a choice about the wide layout: on a phone the open panel would cover the list it
     filters, so the same session still arrives folded there. */
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/pages/jobs.html');
  await expect(toggle(page), 'a phone still starts folded').toHaveAttribute('aria-expanded', 'false');
});
