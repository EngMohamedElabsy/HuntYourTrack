import { test, expect } from '@playwright/test';

// The portals live under /pages/ and are guarded. The old paths ('/auth.html',
// '/admin.html', '/student.html') matched the 404 page, and a guarded page with no
// session redirects to auth.html, so this spec could measure an error document or
// the login page while claiming to check the portal.
const pages: Array<{ path: string; role?: string }> = [
  { path: '/index.html' },
  { path: '/pages/auth.html' },
  { path: '/pages/admin.html', role: 'admin' },
  { path: '/pages/student.html', role: 'student' },
];

for (const target of pages) {
  test(`no horizontal overflow on ${target.path}`, async ({ page }) => {
    if (target.role) {
      await page.goto('/pages/auth.html');
      await page.evaluate((role) => {
        sessionStorage.setItem('hyt_token', `simulated-token-${role}`);
        const user = JSON.stringify({
          id: `user-test-${role}`,
          role,
          email: `${role}@university.edu`,
          name: `${role} user`,
        });
        sessionStorage.setItem('hyt_mock_user', user);
        localStorage.setItem('hyt_mock_user', user);
      }, target.role);
    }

    await page.goto(target.path);
    // The guard reveals the page only after it has resolved the session.
    await page.waitForFunction(
      () => !document.documentElement.classList.contains('hyt-auth-pending'),
      null,
      { timeout: 15000 }
    );

    if (target.role) {
      // Still the portal, not a redirect to the door.
      expect(page.url()).toContain(target.path);
    }

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > (document.documentElement.clientWidth + 2)
    );
    expect(hasHorizontalOverflow).toBe(false);
  });
}
