import { test, expect } from '@playwright/test';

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
