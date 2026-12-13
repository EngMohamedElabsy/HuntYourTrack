import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const origin = 'http://127.0.0.1:4322';

test('the Notifications shortcut stays unpinned on home, catalogue and workspace after reload', async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const email = `bell-pin-${randomUUID()}@example.com`;
  const password = 'LocalBrowserFixture1!';
  const registration = await page.request.post(`${origin}/api/v1/auth/register`, { data: { name: 'Bell Fixture', email, password } });
  expect(registration.status()).toBe(201);
  await page.goto(`${origin}/pages/auth.html?api=${origin}`);
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.locator('#login-submit-btn').click();
  await page.waitForURL('**/student.html*');

  for (const route of ['/', '/pages/courses.html', '/pages/student.html']) {
    await page.goto(`${origin}${route}`);
    const bar = page.locator('#hyt-shared-topbar:visible, .landing-nav:visible').first();
    const chip = bar.locator('#hyt-ws-profile-chip:visible, #hyt-account-chip:visible').first();
    const bell = bar.getByRole('button', { name: 'Notifications', exact: true });
    await expect(bell).toHaveCount(1);
    await chip.click();
    const pin = bar.locator('[data-pin="bell"]:visible');
    await expect(pin).toHaveAttribute('aria-pressed', 'true');
    await pin.click();
    await expect(bell).toHaveCount(0);
    await page.reload();
    await chip.click();
    await expect(pin).toHaveAttribute('aria-pressed', 'false');
    await expect(bell).toHaveCount(0);
    await pin.click();
    await expect(bell).toHaveCount(1);
  }
});
