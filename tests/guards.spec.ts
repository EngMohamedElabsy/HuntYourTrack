import { test, expect } from '@playwright/test';

// The portals live under /pages/. They sat at the site root when this suite was
// written, so the old paths ('/admin.html', '/student.html') matched the 404 page
// and the redirect assertion could not fail for the reason it was written for.
const protectedRoutes = ['/pages/admin.html', '/pages/student.html'];

for (const route of protectedRoutes) {
  test(`unauthenticated access to ${route} redirects to auth.html`, async ({ page, context }) => {
    await context.clearCookies();
    await page.goto(route);
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await page.goto(route);
    await expect(page).toHaveURL(/auth\.html/);
  });
}

test('RBAC: authenticated student cannot access admin console', async ({ page }) => {
  // The guard reads a bearer token (hyt_token) and, when the API cannot be
  // reached, the role of the session the demo sign-in stored (hyt_mock_user).
  // Setting both is what makes this a role check rather than a not-logged-in check.
  await page.goto('/pages/auth.html');
  await page.evaluate(() => {
    sessionStorage.setItem('hyt_token', 'simulated-token-student');
    const user = JSON.stringify({
      id: 'user-test-student',
      role: 'student',
      email: 'student@university.edu',
      name: 'Student User',
    });
    sessionStorage.setItem('hyt_mock_user', user);
    localStorage.setItem('hyt_mock_user', user);
  });
  await page.goto('/pages/admin.html');
  // A student session must be sent away from the admin console, to the door.
  await expect(page).not.toHaveURL(/admin\.html/);
  await expect(page).toHaveURL(/auth\.html/);
});
