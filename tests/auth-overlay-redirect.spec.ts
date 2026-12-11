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
 *
 * What the card answers changed once more after that: it used to send every sign-in to the role's
 * dashboard, even when the person had pressed Sign In on a course they were reading. The card is a
 * frame over that page, so the answer is now the page it covers, handed to the frame as the same
 * redirect the standalone sign-in page already takes and validated by that page before it comes
 * back. A message with no target (the first case) still lands on the dashboard, which is the
 * fallback for a page the role cannot open.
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

test('the real card, opened from a page inside pages/, puts you back on that page signed in', async ({ page }) => {
  /* The journey a person takes: open a provider page, press Sign In, sign in. The overlay frames
     the real card and the real session is created against the lite server, so this covers the
     message, the frame and the navigation together rather than the message alone. The page comes
     back signed in: the same provider page, not the dashboard, and its header says so. */
  await page.goto(`/pages/provider.html?api=${encodeURIComponent(LITE)}`);

  /* The sign-in affordance lives in the shared bar now, one chip on every page, so this reads the
     same control the rest of the app does rather than the page-local actions row that used to
     carry a second copy of it. */
  const signIn = page.locator('#hyt-ws-profile-chip[href*="auth.html"]').first();
  await expect(signIn).toBeVisible();
  await signIn.click();
  await expect(page.locator('#hyt-auth-overlay')).toBeVisible();

  const card = page.frameLocator('#hyt-auth-overlay iframe');
  await card.locator('#login-email').fill('student@huntyourtrack.local');
  await card.locator('#login-password').fill(DEMO_PASSWORD);
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
    card.locator('#login-submit-btn').click(),
  ]);
  await expect(page.locator('#hyt-auth-overlay')).toHaveCount(0);

  expect(new URL(page.url()).pathname, 'the sign-in did not return to the page it was opened on').toBe('/pages/provider.html');
  const token = await page.evaluate(() => sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token'));
  expect(token, 'the sign-in did not create a session').toBeTruthy();
  /* and the bar on that page agrees, without anyone reloading it by hand. The chip stays an
     anchor on a public page - that is the link a browser without the overlay still needs - but
     it stops being the guest link the moment there is a session behind it, and it carries the
     person's name instead of "Sign in". */
  await expect(page.locator('#hyt-ws-profile-chip[data-guest="0"]'), 'the bar still offers the guest sign-in').toHaveCount(1);
  await expect(page.locator('#hyt-ws-user-name'), 'the bar does not name the signed-in person').toHaveText(/Mohamed|student|Elabsy/i);
});

/* The answer the card posts for itself, which is the branch that broke.
 *
 * Every case above posts a role and no target, so the overlay takes its fallback and prefixes it -
 * the branch that was always right. The real card posts a target as well: the redirect it checked
 * against its own location, which is a bare page name relative to pages/ ("student.html"). The
 * overlay used that answer as it stood, so a sign-in started on index.html navigated to
 * /student.html, which the host answers 404, while the same answer from inside pages/ resolved to
 * the right page and kept this suite green. This is the case that reaches the branch: a target,
 * posted from the root.
 */
async function answerTheCardWithTarget(page: import('@playwright/test').Page, role: string, target: string) {
  await page.evaluate((payload) => {
    window.postMessage({ type: 'hyt-auth-done', role: payload.role, target: payload.target }, window.location.origin);
  }, { role, target });
}

async function destinationWithTarget(
  page: import('@playwright/test').Page,
  from: string,
  role: string,
  target: string,
) {
  await page.goto(from);
  await page.waitForFunction(() => !!(window as any).HYT_AUTH_OVERLAY);
  await Promise.all([
    page.waitForURL((url) => url.pathname !== new URL(from, 'http://127.0.0.1:4321').pathname, { waitUntil: 'domcontentloaded' }),
    answerTheCardWithTarget(page, role, target),
  ]);
  return new URL(page.url()).pathname;
}

test('a card that answers with its own redirect lands on the dashboard from the root', async ({ page }) => {
  /* Exactly what frontend/js/auth.js posts: getSafeRedirectTarget(null, 'student') is
     ROLE_REDIRECTS.student, the bare name 'student.html', relative to pages/. */
  const fromRoot = await destinationWithTarget(page, '/index.html', 'student', 'student.html');
  expect(fromRoot, "the card's own answer resolved against the site root instead of pages/").toBe('/pages/student.html');

  /* And the same answer from inside pages/ must not be prefixed twice. */
  const fromPages = await destinationWithTarget(page, '/pages/provider.html', 'student', 'student.html');
  expect(fromPages, "the card's own answer was prefixed twice inside pages/").toBe('/pages/student.html');
});
