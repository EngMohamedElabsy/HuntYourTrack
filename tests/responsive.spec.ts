import { test, expect, Page } from '@playwright/test';

// The portals live under /pages/ and they are account surfaces. A fabricated local
// session no longer opens them (nothing mints one any more), so the portal itself is
// measured against the lite server, signed in for real. The static host is measured
// where it is honest: the landing page, the door, and the gate the door shows.
const LITE = 'http://127.0.0.1:4322';
const DEMO_PASSWORD = 'HuntYourTrack2026!';

const staticPages = [
  { path: '/index.html' },
  { path: '/pages/auth.html' },
  { path: '/pages/admin.html' },
  { path: '/pages/student.html' },
];

const portals = [
  { path: '/pages/admin.html', email: 'admin@huntyourtrack.local' },
  { path: '/pages/student.html', email: 'student@huntyourtrack.local' },
];

async function signIn(page: Page, email: string) {
  await page.goto(`${LITE}/pages/auth.html?api=${LITE}`);
  await page.fill('#login-email', email);
  await page.fill('#login-password', DEMO_PASSWORD);
  await page.click('#login-submit-btn');
  await page.waitForFunction(
    () => !!(sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token')),
    null,
    { timeout: 15000 }
  );
}

async function noOverflow(page: Page): Promise<boolean> {
  return page.evaluate(
    () => document.documentElement.scrollWidth > (document.documentElement.clientWidth + 2)
  );
}

for (const target of staticPages) {
  test(`no horizontal overflow on the static ${target.path}`, async ({ page }) => {
    await page.goto(target.path);
    // The guard reveals the page only after it has resolved what it can show.
    await page.waitForFunction(
      () => !document.documentElement.classList.contains('hyt-auth-pending'),
      null,
      { timeout: 15000 }
    );
    expect(await noOverflow(page)).toBe(false);
  });
}

for (const target of portals) {
  test(`no horizontal overflow on the real ${target.path}`, async ({ page }) => {
    await signIn(page, target.email);
    await page.goto(`${LITE}${target.path}?api=${LITE}`);
    await page.waitForFunction(
      () => !document.documentElement.classList.contains('hyt-auth-pending'),
      null,
      { timeout: 15000 }
    );

    // Still the portal, not a redirect to the door and not the gate.
    expect(new URL(page.url()).pathname).toBe(target.path);
    await expect(page.locator('#hyt-api-gate')).toHaveCount(0);
    expect(await noOverflow(page)).toBe(false);
  });
}
