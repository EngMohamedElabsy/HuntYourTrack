import { test, expect, type Page } from '@playwright/test';

/* Pressing send on an empty composer says what is missing.
 *
 * The provider seat's Messages panel with no conversations is one composer and nothing else. Press
 * send with nothing written and the handler returned at once: no request, no sentence, no change
 * on the page. Every other empty state in the product says what to do; this one was silent, so a
 * person who pressed send could not tell whether the press had been heard.
 *
 * The sentence goes in the status line the panel already writes "Not sent: ..." into on a failed
 * send, and the cursor goes back in the box. Nothing is sent: the assertion counts the writes, not
 * the page's own idea of what it did. The same handler serves the student, employer, provider and
 * admin panels, so the words are about the box and not about the seat.
 *
 * The lite server is the one playwright.config.ts boots; ?api= points the page at it, which is how
 * a page turns the API on for a loopback origin (frontend/js/api-config.js). */

const LITE = 'http://127.0.0.1:4322';
const SEAT = { email: 'provider@huntyourtrack.local', password: 'HuntYourTrack2026!' };
const EMPTY_SEND = 'Write a message first.';

async function signedInAsTheProviderSeat(page: Page) {
  const login = await page.request.post(LITE + '/api/v1/auth/login', { data: SEAT });
  expect(login.ok(), 'the lite server signed the provider seat in').toBe(true);
  const { token } = await login.json();
  expect(token, 'the seat has a session token').toBeTruthy();
  await page.context().addInitScript((t) => {
    try { localStorage.setItem('hyt_token', t); } catch (err) {}
  }, token);
}

test('pressing send with nothing written says so, and sends nothing', async ({ page }) => {
  const writes: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'GET' || r.method() === 'HEAD' || r.method() === 'OPTIONS') return;
    if (/\/api\/v1\//.test(r.url())) writes.push(r.method() + ' ' + r.url());
  });

  await signedInAsTheProviderSeat(page);
  await page.goto(`${LITE}/pages/provider.html?api=${LITE}`);

  const composer = page.locator('#hyt-provider-messages-panel [data-composer="new"]');
  await expect(composer, 'the seat with no conversations gets one composer').toBeVisible({ timeout: 45000 });
  const status = composer.locator('[data-status]');
  const input = composer.locator('[data-composer-input]');
  await expect(input).toHaveValue('');
  await expect(status, 'nothing has been said yet, so the status line is empty').toHaveText('');

  await composer.locator('button[type="submit"]').click();

  await expect(status, 'the page says what is missing').toHaveText(EMPTY_SEND);
  await expect(input, 'the cursor is back in the box').toBeFocused();
  await expect(input, 'the box is left as the person left it').toHaveValue('');
  expect(writes, 'an empty press writes nothing to the server').toEqual([]);

  /* and nothing was sent: the panel still offers the one composer, and there is no conversation
     for the press to have opened */
  await expect(composer).toBeVisible();
  await expect(page.locator('#hyt-provider-messages-panel [data-open]')).toHaveCount(0);
});
