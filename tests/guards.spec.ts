import { test, expect } from '@playwright/test';

// The portals live under /pages/ and they are account surfaces. They sat at the site
// root when this suite was written, so the old paths ('/admin.html', '/student.html')
// matched the 404 page and the assertion could not fail for the reason it was written
// for. Then they redirected to the door whenever the API was unreachable, which on the
// static host is always; that redirect is gone, because a sign-in page cannot sign
// anyone in without a server. Then they were replaced by a whole-page card, which was a
// dead gate: a reader could see nothing of what the product does. What is left to check
// here is the honest state: the page stays, it renders the rows that ship with the site,
// and one line says it is read-only. The role check against a real session lives in
// lite-on-path.spec.ts, where there is a backend to check it against.
const protectedRoutes = [
  { path: '/pages/admin.html', surface: 'The admin console' },
  { path: '/pages/student.html', surface: 'The student dashboard' },
  { path: '/pages/employer.html', surface: 'The employer workspace' },
];

for (const route of protectedRoutes) {
  test(`no session and no API: ${route.path} renders read-only and says so`, async ({ page, context }) => {
    await context.clearCookies();
    await page.goto(route.path);
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await page.goto(route.path);

    // It stays on its own URL instead of bouncing to a door that cannot open.
    expect(new URL(page.url()).pathname).toBe(route.path);

    // And it is the page, not a card about the page: one line says what it runs on.
    await expect(page.locator('#hyt-api-gate')).toHaveCount(0);
    await expect(page.locator('#hyt-readonly-bar')).toHaveText('Read-only: shipped data, no server. Writes are off.');
    await expect(page.locator('.hyt-ws-section.active')).toBeVisible();

    // Nothing was stored to make it look signed in.
    const stored = await page.evaluate(() => sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token'));
    expect(stored).toBeNull();
  });
}
