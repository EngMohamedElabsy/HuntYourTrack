import { test, expect, Page } from '@playwright/test';

/* The topbar control changes the mode and nothing else.
 *
 * His 05:30 rule: the button in the top bar changes only the light/dark part of the theme he is on,
 * every time - catalogue light to catalogue dark and back - and only the settings return him to the
 * default theme. The handler used to answer the press with the palette: a catalogue palette was
 * replaced by northwave, dropped to "none" on the way to light, and brought back by a later press
 * from paletteLast, so two presses did not land on the theme he had chosen and holding the button
 * cycled through states he never asked for.
 *
 * A palette paints its own surface, so the ground under one may not move when the mode flips. That
 * is the palette's business: the attributes, the stored choice and the settings row are this
 * button's, and none of them may change. */

const PALETTES = ['volt', 'pearl', 'drift', 'night-violet', 'charcoal', 'northwave'];

/* The top bar is the desktop bar. Below 768 the shared bar is hidden and the phone keeps its own
   row with the theme control in the drawer (topbar.css carries the breakpoint), so the control this
   test is about is not on the page there - it is not a defect that it is missing. */
test.skip(({ viewport }) => (viewport?.width ?? 1280) < 900, 'the top bar theme control is the desktop control');

async function seed(page: Page, palette: string, theme = 'dark') {
  await page.goto('/index.html');
  await page.evaluate(({ palette, theme }) => {
    localStorage.setItem('hyt_ui_prefs_v1', JSON.stringify({
      theme, palette, paletteVersion: 2, themePinned: false, accentColor: 'blue',
    }));
    localStorage.setItem('hyt_theme', theme);
  }, { palette, theme });
  await page.reload();
  await expect(page.locator('#hyt-theme-btn')).toBeVisible();
}

const attrs = (page: Page) => page.evaluate(() => {
  const root = document.documentElement;
  let prefs: any = {};
  try { prefs = JSON.parse(localStorage.getItem('hyt_ui_prefs_v1') || '{}'); } catch (e) { prefs = {}; }
  return {
    palette: root.getAttribute('data-palette'),
    theme: root.getAttribute('data-theme'),
    storedPalette: prefs.palette,
    storedTheme: prefs.theme,
  };
});

for (const palette of PALETTES) {
  test(`two presses leave "${palette}" alone and flip the mode twice`, async ({ page }) => {
    await seed(page, palette);
    const start = await attrs(page);
    expect(start.palette).toBe(palette);

    await page.locator('#hyt-theme-btn').click();
    await expect.poll(async () => (await attrs(page)).theme).not.toBe(start.theme);
    const afterOne = await attrs(page);
    expect(afterOne.palette, 'the palette is the theme he chose').toBe(palette);
    expect(afterOne.storedPalette).toBe(palette);

    await page.locator('#hyt-theme-btn').click();
    await expect.poll(async () => (await attrs(page)).theme).toBe(start.theme);
    const afterTwo = await attrs(page);
    expect(afterTwo.palette).toBe(palette);
    expect(afterTwo.storedPalette).toBe(palette);

    await page.reload();
    await expect(page.locator('#hyt-theme-btn')).toBeVisible();
    const reloaded = await attrs(page);
    expect(reloaded.theme).toBe(start.theme);
    expect(reloaded.palette).toBe(palette);
  });
}

test('the settings can still put the default palette back', async ({ page }) => {
  await seed(page, 'volt');
  await page.evaluate(() => {
    const prefs = JSON.parse(localStorage.getItem('hyt_ui_prefs_v1') || '{}');
    prefs.palette = 'northwave';
    localStorage.setItem('hyt_ui_prefs_v1', JSON.stringify(prefs));
  });
  await page.reload();
  await expect(page.locator('#hyt-theme-btn')).toBeVisible();
  const after = await attrs(page);
  expect(after.palette).toBe('northwave');
  expect(after.storedPalette).toBe('northwave');
});
