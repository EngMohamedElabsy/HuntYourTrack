import { test, expect, Page } from '@playwright/test';
import { signIn } from './support/sign-in';

/* The account surfaces on the static host.
 *
 * Two states, and the difference between them is the whole point of the demo session:
 *
 *   no session: the pages are shipped previews and writes are off; only the admin preview
 *   says provisioning is unavailable. Student and employer pages keep the sign-in route.
 *
 *   a session: frontend/js/local-api.js keeps one in this browser, the guard resolves it the
 *   same way it resolves a server session, and the page is the account's own.
 */
const PREVIEW_LINE = 'Preview: shipped data. Sign in to save, apply and keep it in this browser.';
/* The admin console states this in its own header beside the figures, not in the strip at the
   top of the page: the strip said the same sentence twice on one screen and was removed there. */
const ADMIN_PREVIEW_LINE = 'This is preview data, so admin provisioning is off in the demo.';

const protectedRoutes = [
  { path: '/pages/admin.html' },
  { path: '/pages/student.html' },
  { path: '/pages/employer.html' },
];

for (const route of protectedRoutes) {
  test(`no session: ${route.path} is the shipped preview`, async ({ page, context }) => {
    await context.clearCookies();
    await page.goto(route.path);
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await page.goto(route.path);

    // It stays on its own URL: no card, no gate, no bounce.
    expect(new URL(page.url()).pathname).toBe(route.path);
    await expect(page.locator('#hyt-api-gate')).toHaveCount(0);
    if (route.path === '/pages/admin.html') {
      // the console says it in its own header; the strip at the top of the page is gone there
      await expect(page.locator('#hyt-readonly-bar')).toHaveCount(0);
      await expect(page.locator('.hyt-readonly-reason').first()).toHaveText(ADMIN_PREVIEW_LINE);
    } else {
      await expect(page.locator('#hyt-readonly-bar')).toHaveText(PREVIEW_LINE);
    }
    await expect(page.locator('.hyt-ws-section.active')).toBeVisible();

    // Nothing was stored to make it look signed in.
    expect(await page.evaluate(() => sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token'))).toBeNull();
  });
}

test('a demo account created from the card reaches the dashboard it was going to', async ({ page }) => {
  await page.goto('/pages/auth.html?redirect=student');
  await page.locator('#btn-signup').click();
  await page.locator('#signup-name').fill('Returning Visitor');
  await page.locator('#signup-email').fill('returning.visitor@example.com');
  await page.locator('#signup-password').fill('HuntYourTrack2026!');
  await page.locator('#signup-password-confirm').fill('HuntYourTrack2026!');
  await page.locator('#signup-submit-btn').click();

  await page.waitForURL(/\/pages\/student\.html/, { timeout: 15000 });
  await expect(page.locator('h1').first()).toContainText('Returning Visitor');
  await expect(page.locator('#hyt-readonly-bar')).toHaveCount(0);
});

/* The password is typed twice, and a mismatch is refused in words before an account is made. */
test('two passwords that do not agree are refused, and no account is created', async ({ page }) => {
  await page.goto('/pages/auth.html');
  await page.locator('#btn-signup').click();
  await page.locator('#signup-name').fill('Mismatch Student');
  await page.locator('#signup-email').fill('mismatch.student@example.com');
  await page.locator('#signup-password').fill('HuntYourTrack2026!');
  await page.locator('#signup-password-confirm').fill('HuntYourTrack2027!');
  await page.locator('#signup-role').selectOption('student');
  await page.locator('#signup-submit-btn').click();

  await expect(page.locator('#auth-status')).toHaveText('The two passwords do not match. Type the same one in both boxes.');
  expect(new URL(page.url()).pathname, 'it stays on the form').toContain('/pages/auth.html');
});

/* The first-run flow is where a brand-new student now lands, and it is the reason the sign-ups in
   this suite ask for the dashboard with ?redirect=student: they are testing guards, not the flow.
   This test covers the new landing itself, so the behaviour is asserted rather than tolerated. */
test('a brand-new student lands on the first-run flow, not an empty dashboard', async ({ page }) => {
  await page.goto('/pages/auth.html');
  await page.locator('#btn-signup').click();
  await page.locator('#signup-name').fill('First Run Student');
  await page.locator('#signup-email').fill('first.run.student@example.com');
  await page.locator('#signup-password').fill('HuntYourTrack2026!');
  await page.locator('#signup-password-confirm').fill('HuntYourTrack2026!');
  await page.locator('#signup-role').selectOption('student');
  await page.locator('#signup-submit-btn').click();

  await page.waitForURL(/\/pages\/onboarding\.html/, { timeout: 15000 });
  // And the flow draws its first question from the shipped catalogue rather than an empty card.
  await expect(page.locator('.ob-q')).toHaveText('The top of your CV', { timeout: 30000 });
  await expect(page.locator('.ob-count')).toContainText('Question 1 of');
});

test('a session for the wrong kind of account is refused, and says which', async ({ page }) => {
  await page.goto('/pages/auth.html?redirect=student');
  await page.locator('#btn-signup').click();
  await page.locator('#signup-name').fill('Student Not Employer');
  await page.locator('#signup-email').fill('student.not.employer@example.com');
  await page.locator('#signup-password').fill('HuntYourTrack2026!');
  await page.locator('#signup-password-confirm').fill('HuntYourTrack2026!');
  await page.locator('#signup-role').selectOption('student');
  await page.locator('#signup-submit-btn').click();
  await page.waitForURL(/\/pages\/student\.html/, { timeout: 15000 });

  await page.goto('/pages/admin.html');
  /* Signed in, on another account type's page. This used to bounce to auth.html?error=unauthorized,
     which paints a sign-in form in front of somebody who is already signed in - a head administrator
     reported the console as unreachable because of it. The contract now: the page stays where it is,
     the card names the account type it needs and the one this is, the session survives, and the one
     button reaches the workspace this account actually has. */
  await expect(page.locator('#hyt-wrong-workspace')).toBeVisible({ timeout: 10000 });
  await expect(page).toHaveURL(/\/pages\/admin\.html/);
  await expect(page.locator('#hyt-wrong-workspace h1')).toContainText('signed in as a student');
  await expect(page.locator('#hyt-wrong-workspace a.hyt-so-in')).toHaveAttribute('href', 'student.html');
  await page.locator('#hyt-wrong-workspace a.hyt-so-in').click();
  await page.waitForURL(/\/pages\/student\.html/, { timeout: 15000 });
  /* The session was never cleared, so the workspace opens instead of asking for a sign-in again. */
  await expect(page).not.toHaveURL(/auth\.html/);
});

/* ---------------------------------------------------------------------------------------------
 * A session check that does not answer.
 *
 * The guard allows its own check ten seconds. A signed-in person whose /auth/me takes longer than
 * that used to be sent to auth.html, which paints a sign-in form in front of somebody who is still
 * signed in: they see no error, only the form, so it reads as having been logged out for no reason.
 *
 * The contract now: only an explicit refusal bounces. No answer keeps the page, its session and its
 * URL, and says it is still checking, with a press that asks again - and it asks again on its own.
 *
 * These run against the lite server with the API on, because the check has to be a real request a
 * route can hold. On the static host local-api.js answers it inside the page, where nothing can
 * delay it.
 */
const LITE = 'http://127.0.0.1:4322';

async function signedInEmployer(page: Page): Promise<void> {
  /* The switch api-config.js reads: a stored hytApiBase turns the API on for every page in this
     browser, which is what ?api= leaves behind on the first visit. */
  await page.addInitScript((base: string) => {
    try { window.localStorage.setItem('hytApiBase', base); } catch (e) { /* storage blocked */ }
  }, LITE);
  await signIn(page, 'employer@huntyourtrack.local', { landing: /employer\.html/ });
}

/* Holds the first session check past the guard's ten seconds and lets every later one through. The
   delay is what a slow connection does to that call; the next one answering at once is the server
   coming back. */
async function holdFirstSessionCheck(page: Page, ms: number): Promise<void> {
  let seen = 0;
  await page.route('**/api/v1/auth/me', async (route) => {
    seen += 1;
    if (seen === 1) await new Promise((resolve) => setTimeout(resolve, ms));
    await route.continue();
  });
}

test('a session check that does not answer keeps the employer page, and it opens when the answer comes', async ({ page }) => {
  await signedInEmployer(page);
  await holdFirstSessionCheck(page, 12000);
  await page.goto(`${LITE}/pages/employer.html?api=${LITE}`);

  // Past the ten seconds the guard allows: still on its own URL, saying what is true.
  const card = page.locator('#hyt-auth-checking');
  await expect(card).toBeVisible({ timeout: 20000 });
  await expect(card).toContainText('Still checking your session');
  expect(new URL(page.url()).pathname, 'the page stays where it is').toBe('/pages/employer.html');
  // Not a signed-out card, not another account type's card, and the session is still in the browser.
  await expect(page.locator('#hyt-signed-out')).toHaveCount(0);
  await expect(page.locator('#hyt-wrong-workspace')).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token') || '')).not.toBe('');

  // No press: the next check answers, and the workspace it was going to opens, without a reload.
  await expect(page.locator('#hyt-auth-checking')).toHaveCount(0, { timeout: 25000 });
  expect(new URL(page.url()).pathname).toBe('/pages/employer.html');
  await expect(page.locator('.hyt-ws-section.active')).toBeVisible();
});

test('the still-checking card asks again on a press', async ({ page }) => {
  await signedInEmployer(page);
  await holdFirstSessionCheck(page, 12000);
  await page.goto(`${LITE}/pages/employer.html?api=${LITE}`);

  await expect(page.locator('#hyt-checking-again')).toBeVisible({ timeout: 20000 });
  await page.locator('#hyt-checking-again').click();
  await expect(page.locator('#hyt-auth-checking')).toHaveCount(0, { timeout: 15000 });
  await expect(page.locator('.hyt-ws-section.active')).toBeVisible();
});

test('a refused session still goes to the sign-in card, as it did', async ({ page }) => {
  await signedInEmployer(page);
  /* The server says no, twice: the session read is refused and so is the cookie behind it, which is
     the only case in which a bounce is the right answer. */
  const refused = (route: any) => route.fulfill({
    status: 401,
    contentType: 'application/json',
    body: JSON.stringify({ success: false, error: 'Not authenticated' }),
  });
  await page.route('**/api/v1/auth/me', refused);
  await page.route('**/api/v1/auth/session-token', refused);

  await page.goto(`${LITE}/pages/employer.html?api=${LITE}`);
  await page.waitForURL(/auth\.html\?.*error=session_expired/, { timeout: 20000 });
  expect(new URL(page.url()).searchParams.get('redirect')).toBe('employer');
  await expect(page.locator('#hyt-auth-checking')).toHaveCount(0);
});
