import { test, expect, Page } from '@playwright/test';

const PAGES = [
  '/pages/courses.html',
  '/pages/internships.html',
  '/pages/jobs.html',
  '/pages/providers.html',
];
const VIEWPORTS = [
  { label: '1440', width: 1440, height: 900 },
  { label: '375', width: 375, height: 812 },
];
const THEMES = ['light', 'dark'];

/* The panel's motion depends on where the panel is placed, not on the menu. Above the breakpoint
   it is anchored to its trigger and grows from the corner that touches it; below the breakpoint it
   is a bottom sheet over a backdrop and rises from the window edge. The breakpoint is the one in
   frontend/css/popover-menu.css, and this is the only place in the suite that needs to know it. */
const SHEET_BREAKPOINT = 700;
const expectedAnimation = (width: number) => (width <= SHEET_BREAKPOINT ? 'hytMenuSheetUp' : 'hytMenuGrow');

async function openRailIfFolded(page: Page) {
  const fold = page.locator('.hyt-filter-toggle, .hyt-filters-toggle').first();
  /* Press only when the button says the rail is shut: the rail opens on load at 1100 and above now, which is the filter default he asked for, so a
     press here closed it and this step then waited for an open the press had taken away. */
  if (await fold.isVisible().catch(() => false) && (await fold.getAttribute('aria-expanded')) !== 'true') {
    await fold.click();
    await expect(fold).toHaveAttribute('aria-expanded', 'true');
  }
}

for (const path of PAGES) {
  for (const viewport of VIEWPORTS) {
    for (const theme of THEMES) {
      test(`${path} custom filter menus open at ${viewport.label}px in ${theme} theme`, async ({ page }, testInfo) => {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.goto(path);
        await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
        await openRailIfFolded(page);
        /* The discipline row is hidden on courses and internships by design - the chip row above
           the grid is that facet's one face - so this spec reads the triggers a person can reach.
           Every visible filter is still required to be a custom menu with motion. */
        const triggers = page.locator('.hyt-filter-toolbar .hyt-menu-trigger:visible');
        await expect(triggers.first()).toBeVisible({ timeout: 20000 });

        const count = await triggers.count();
        expect(count, 'all filter selects use the custom menu trigger').toBeGreaterThan(0);
        for (let i = 0; i < count; i++) {
          const trigger = triggers.nth(i);
          await trigger.click();
          await expect(trigger).toHaveAttribute('aria-expanded', 'true');
          const id = await trigger.getAttribute('aria-controls');
          const panel = page.locator(`#${id}`);
          await expect(panel).toBeVisible();
          const animation = await panel.evaluate((el) => getComputedStyle(el).animationName);
          expect(animation, `panel motion at ${viewport.label}px`).toContain(expectedAnimation(viewport.width));
          if (i === 0) {
            await page.screenshot({ path: testInfo.outputPath('filter-menu-open.png') });
          }
          await page.keyboard.press('Escape');
          await expect(trigger).toHaveAttribute('aria-expanded', 'false');
        }
      });
    }
  }
}

test('large provider menu animates the panel without animating every option', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/pages/courses.html');
  await page.waitForFunction(() => (document.querySelector<HTMLSelectElement>('#filter-provider')?.options.length ?? 0) > 200);
  await openRailIfFolded(page);
  const select = page.locator('#filter-provider');
  const trigger = page.locator('#filter-provider-trigger');
  const panel = page.locator(`#${await trigger.getAttribute('aria-controls')}`);
  await trigger.click();
  const rows = panel.getByRole('option');
  await expect(rows).toHaveCount(await select.locator('option').count());
  const projectWidth = page.viewportSize()!.width;
  expect(await panel.evaluate(el => getComputedStyle(el).animationName)).toContain(expectedAnimation(projectWidth));
  expect(await rows.nth(1).evaluate(el => getComputedStyle(el).animationName)).toBe('none');
  const provider = await rows.nth(1).getAttribute('data-value');
  await rows.nth(1).click();
  await expect(select).toHaveValue(provider!);
  await expect(trigger).toBeFocused();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await trigger.press('Enter');
  await expect(panel).toBeVisible();
  expect(await panel.evaluate(el => getComputedStyle(el).animationName)).toBe('none');
});
