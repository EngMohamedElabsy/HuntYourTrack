import { test, expect } from '@playwright/test';

/* Where a sign-in lands, from both depths of the site.
 *
 * The sign-in card is pages/auth.html, framed over whatever page the visitor was reading. It lives
 * in pages/, so the destination it answers with ("student.html") is relative to pages/. The overlay
 * that receives that answer used to add pages/ to it as well, so a sign-in started from any page
 * inside pages/ navigated to pages/pages/student.html and the server answered 404. The pages that
 * load the overlay are exactly the pages inside pages/ (courses, internships, jobs, providers,
 * provider, search, details, roadmap, onboarding, student), so the catalogue-to-sign-in journey,
 * which is the one a visitor actually takes, hit it every time.
 *
 * The root pages were always fine, and the second case here keeps them that way.
 */

const LITE = 'http://127.0.0.1:4322';
const DEMO_PASSWORD = 'HuntYourTrack2026!';

/* The same message pages/auth.html posts when it finishes in an embedded card. Sent from the page
   itself, so the overlay's origin check passes without opening the frame. */
async function answerTheCard(page: import('@playwright/test').Page, role: string) {
  await page.evaluate((r) => {
    window.postMessage({ type: 'hyt-auth-done', role: r }, window.location.origin);
  }, role);
}

async function destinationAfter(page: import('@playwright/test').Page, from: string, role: string) {
  await page.goto(from);
  await page.waitForFunction(() => !!(window as any).HYT_AUTH_OVERLAY);
  await Promise.all([
    page.waitForURL((url) => url.pathname !== new URL(from, 'http://127.0.0.1:4321').pathname, { waitUntil: 'domcontentloaded' }),
    answerTheCard(page, role),
  ]);
  return new URL(page.url()).pathname;
}

test('a sign-in from inside pages/ lands on the destination once, and one from the root still lands', async ({ page }) => {
  /* From a catalogue page, which is where a visitor starts: the destination is a single pages/
     deep, not two. */
  const fromPages = await destinationAfter(page, '/pages/provider.html', 'student');
  expect(fromPages, 'a sign-in from /pages/ landed on a doubled path').toBe('/pages/student.html');

  /* From the root, which worked before the fix and has to keep working. */
  const fromRoot = await destinationAfter(page, '/index.html', 'student');
  expect(fromRoot, 'a sign-in from the root did not reach the dashboard').toBe('/pages/student.html');
});

test('the real card, opened from a page inside pages/, lands on the dashboard once', async ({ page }) => {
  /* The journey a person takes: open a provider page, press Sign In, sign in. The overlay frames
     the real card and the real session is created against the lite server, so this covers the
     message, the frame and the navigation together rather than the message alone. */
  await page.goto(`/pages/provider.html?api=${encodeURIComponent(LITE)}`);

  const signIn = page.locator('#subpage-auth-actions a[href*="auth.html"]').first();
  await expect(signIn).toBeVisible();
  await signIn.click();
  await expect(page.locator('#hyt-auth-overlay')).toBeVisible();

  const card = page.frameLocator('#hyt-auth-overlay iframe');
  await card.locator('#login-email').fill('student@huntyourtrack.local');
  await card.locator('#login-password').fill(DEMO_PASSWORD);
  await Promise.all([
    page.waitForURL((url) => url.pathname !== '/pages/provider.html', { waitUntil: 'domcontentloaded', timeout: 20000 }),
    card.locator('#login-submit-btn').click(),
  ]);

  expect(new URL(page.url()).pathname, 'the real sign-in landed on a doubled path').toBe('/pages/student.html');
  const token = await page.evaluate(() => sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token'));
  expect(token, 'the sign-in did not create a session').toBeTruthy();
});
