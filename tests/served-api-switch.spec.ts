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

test('served by a plain static server: the demo session answers, and no refusal sentence leaks', async ({ page }) => {
  await page.goto('/pages/auth.html');
  const state = await page.evaluate(() => ({
    useServer: (window as any).HYT_API_CONFIG.useServer,
    demo: (window as any).HYT_LOCAL_API.active(),
    gate: !!document.getElementById('hyt-api-gate'),
    card: !!document.getElementById('login-form'),
  }));
  expect(state.useServer, 'python -m http.server answers nothing under /api/v1').toBe(false);
  expect(state.demo, 'so the session is kept in this browser').toBe(true);
  expect(state.gate, 'a notice over a dead page is not the answer any more').toBe(false);
  expect(state.card, 'the card is the page at every width').toBe(true);

  /* The attempt is answered in the page. It is an answer, not a refusal: this browser checked
     the address and the password itself. */
  await page.locator('#login-email').fill('someone@example.com');
  await page.locator('#login-password').fill('Whatever123!');
  await page.locator('#login-submit-btn').click();
  const status = page.locator('#auth-status');
  /* The sentence the demo session answers with, in the words the product settled on: the refusal
     names the two fields the reader can change rather than calling the attempt invalid. */
  await expect(status).toHaveText('Email or password is not correct.');

  /* And no sentence on this page tells a reader to run a server, open a port or edit a URL. */
  const body = await page.evaluate(() => document.body.innerText);
  for (const phrase of ['npm start', 'PORT=', '?api=', '/api/v1', 'run the backend', 'static preview']) {
    expect(body, phrase).not.toContain(phrase);
  }
});
