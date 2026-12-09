import { test, expect } from '@playwright/test';

/* A page served by the app itself is already talking to the API: no ?api=, no stored key.
 *
 * The switch used to be false there, because useServer came only from ?api= or a stored
 * hytApiBase. npm start, open /pages/auth.html, press Sign In, and the page told the reader to
 * open it with ?api=http://localhost:3000 - pointing at the server that had just served it.
 *
 * frontend/js/api-config.js now asks its own origin for /health before the surfaces decide, so a
 * page from the app is server-backed and a page from a plain file server still is not. */

const LITE = 'http://127.0.0.1:4322';

test('served by the app: the API is on with no query parameter and no stored key', async ({ page }) => {
  await page.goto(`${LITE}/pages/auth.html`);
  const state = await page.evaluate(() => ({
    useServer: (window as any).HYT_API_CONFIG.useServer,
    stored: window.localStorage.getItem('hytApiBase'),
    gate: !!document.getElementById('hyt-api-gate'),
    form: !!document.getElementById('login-form'),
  }));
  expect(state.stored, 'no stored key: this is the first visit').toBeNull();
  expect(state.useServer, 'a page from the app is server-backed').toBe(true);
  expect(state.gate, 'so it must not render the static-preview card').toBe(false);
  expect(state.form, 'the sign-in form is the page').toBe(true);
});

test('served by a plain static server: still the static preview', async ({ page }) => {
  await page.goto('/pages/auth.html');
  const state = await page.evaluate(() => ({
    useServer: (window as any).HYT_API_CONFIG.useServer,
    gate: !!document.getElementById('hyt-api-gate'),
  }));
  expect(state.useServer, 'python -m http.server answers nothing under /api/v1').toBe(false);
  expect(state.gate, 'so the card is the honest thing to show').toBe(true);
});
