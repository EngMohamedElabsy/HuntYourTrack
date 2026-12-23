import { test, expect, Page } from '@playwright/test';

/* The palette is chosen by pressing a card, which nothing tested.
 *
 * The two existing theme specs seed localStorage and reload, and palette-picker is source
 * assertions, so the one interaction the whole appearance system exists for - a person pressing a
 * palette card - had no test. That gap is why a session could spend an evening measuring a copy of
 * the gallery that nothing paints: 17 cards in the DOM, every one 0px wide, inside a collapsed
 * "Design" fold in the settings section.
 *
 * This spec walks the route a person walks: the dock's Profile Settings, the Interface view, the
 * Design fold, then a real pointer press on the card. It reads the root attribute and the store
 * afterwards, because a card that looks selected and writes nothing is the failure that matters.
 *
 * Sand and Forest are the two it presses: they were styled in style.css and offered nowhere until
 * they were added to the registry, so they are the pair whose press proves the wiring end to end. */

const LITE = 'http://127.0.0.1:4322';
const SITE = 'http://127.0.0.1:4321';
const PW = 'HuntYourTrack2026!';

test.skip(({ viewport }) => (viewport?.width ?? 1280) < 900, 'the settings section and its folds are the desktop console');

async function signIn(page: Page) {
  await page.goto(`${SITE}/pages/auth.html?api=${LITE}`);
  await page.fill('#login-email', 'student@huntyourtrack.local');
  await page.fill('#login-password', PW);
  await page.click('#login-submit-btn');
  await page.waitForFunction(
    () => !!(sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token')),
    null,
    { timeout: 20000 },
  );
  await page.goto(`${SITE}/pages/student.html?api=${LITE}`);
  await expect(page.locator('#hyt-side-dock')).toBeVisible();
}

const state = (page: Page) => page.evaluate(() => {
  let prefs: any = {};
  try { prefs = JSON.parse(localStorage.getItem('hyt_ui_prefs_v1') || '{}'); } catch { prefs = {}; }
  return {
    palette: document.documentElement.getAttribute('data-palette'),
    theme: document.documentElement.getAttribute('data-theme'),
    stored: prefs.palette,
    ground: getComputedStyle(document.documentElement).getPropertyValue('--color-background').trim(),
    body: getComputedStyle(document.body).backgroundColor,
  };
});

/* Everything a person does to reach the gallery, in the order they do it. */
async function openGallery(page: Page) {
  await page.locator('#hyt-side-dock .hyt-dock-btn[data-section="settings"]').click();
  const interfaceTab = page.locator('[data-ws-section="settings"] .hyt-subtab-btn[data-settings-view="appearance"]').first();
  await expect(interfaceTab).toBeVisible();
  await interfaceTab.click();
  const fold = page.locator('details.hyt-fold[data-fold="design"]');
  await expect(fold).toBeVisible();
  if (!(await fold.evaluate((d: HTMLDetailsElement) => d.open))) {
    await fold.locator('summary').click();
  }
  await expect(page.locator('.hyt-pal-card[data-value="sand"]')).toBeVisible();
}

test('pressing a palette card sets the palette, the mode and the store', async ({ page }) => {
  await signIn(page);
  const before = await state(page);
  await openGallery(page);

  for (const [id, ground] of [['sand', '#faf3e6'], ['forest', '#f0f6f1']] as const) {
    const card = page.locator(`.hyt-pal-card[data-value="${id}"]`);
    await expect(card).toBeVisible();
    await card.click();
    await expect.poll(async () => (await state(page)).palette).toBe(id);
    const after = await state(page);
    expect(after.stored, `${id} is written to the store, not only painted`).toBe(id);
    expect(after.theme, `${id} is a light palette and opens light`).toBe('light');
    expect(after.ground, `${id} paints its own paper`).toBe(ground);
    expect(after.ground).not.toBe(before.ground);
    await expect(card).toHaveAttribute('aria-checked', 'true');
  }
});
