import { test, expect, Page } from '@playwright/test';

/* Enter in a field ends the line; it does not save the profile.
 *
 * The defect this holds shut: pressing Enter in the name field submitted the whole profile form.
 * The probe that found it typed into the name field, pressed Enter, and the stored account came
 * back as "Mariam Adelpython" - one keystroke committing a field the person had not finished, and
 * every other field on the form with it.
 *
 * The assertions are about the stored record, not the form: the field keeps the typed text, and
 * the account the server holds is unchanged. A guard that only stopped the submit event would still
 * let a second write path through, so the read afterwards is the one that matters. */

const LITE = 'http://127.0.0.1:4322';
const SITE = 'http://127.0.0.1:4321';
const PW = 'HuntYourTrack2026!';
const EMAIL = 'student@huntyourtrack.local';

test.skip(({ viewport }) => (viewport?.width ?? 1280) < 900, 'the settings section is the desktop console');

async function signIn(page: Page) {
  await page.goto(`${SITE}/pages/auth.html?api=${LITE}`);
  await page.fill('#login-email', EMAIL);
  await page.fill('#login-password', PW);
  await page.click('#login-submit-btn');
  await page.waitForFunction(
    () => !!(sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token')),
    null,
    { timeout: 20000 },
  );
  await page.goto(`${SITE}/pages/student.html?api=${LITE}#settings`);
  await expect(page.locator('#student-settings-form')).toBeVisible({ timeout: 20000 });
}

/* The account as the server holds it, read with the page's own token. */
async function storedName(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const token = sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token') || '';
    const res = await fetch('/api/v1/auth/me', { headers: { Authorization: `Bearer ${token}` } });
    const body = await res.json();
    const user = body.user || body.data || body;
    return String(user.name || '');
  });
}

test('Enter in the name field leaves the account alone', async ({ page }) => {
  await signIn(page);
  const before = await storedName(page);
  expect(before.length).toBeGreaterThan(0);

  const field = page.locator('#settings-name');
  await field.click();
  await field.press('Control+A');
  await field.type('Probe Name');
  await field.press('Enter');

  /* the keystroke is not a save: the server still holds what it held */
  expect(await storedName(page)).toBe(before);
  /* and the edit is still in the field, waiting for the person to press Save */
  await expect(field).toHaveValue('Probe Name');
  /* nothing claims a save happened */
  await expect(page.locator('#student-settings-status')).toHaveText('');
});

test('the form still saves from its own button', async ({ page }) => {
  await signIn(page);
  const before = await storedName(page);
  const field = page.locator('#settings-name');
  await field.click();
  await field.press('Control+A');
  await field.type(before);
  await page.locator('#save-student-settings-btn').click();
  await expect(page.locator('#student-settings-status')).toContainText('Profile saved');
  expect(await storedName(page)).toBe(before);
});

test('Enter still makes a new line in the bio', async ({ page }) => {
  await signIn(page);
  const bio = page.locator('#settings-bio');
  await bio.click();
  await bio.press('Control+A');
  await bio.type('first');
  await bio.press('Enter');
  await bio.type('second');
  await expect(bio).toHaveValue(/first\nsecond/);
});
