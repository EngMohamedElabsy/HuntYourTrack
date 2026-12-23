import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { LITE_ORIGIN, registerStudent, signIn } from './support/sign-in';

/* The account and the session are the shared ones (tests/support/sign-in.ts). What stays here is
   this spec's subject: the bell stays unpinned across a reload, on three routes. */
const origin = LITE_ORIGIN;

test('the Notifications shortcut stays unpinned on home, catalogue and workspace after reload', async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const made = await registerStudent(page.request, {
    name: 'Bell Fixture',
    email: `bell-pin-${randomUUID()}@example.com`,
    password: 'LocalBrowserFixture1!',
  });
  expect(made.status).toBe(201);
  await signIn(page, made.email, { password: made.password, landing: /\/pages\/student\.html/ });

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

test('saving an unrelated workspace preference does not clear default shortcuts', async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const email = `pin-defaults-${randomUUID()}@example.com`;
  const password = 'LocalBrowserFixture1!';
  const registration = await page.request.post(`${origin}/api/v1/auth/register`, { data: { name: 'Pin Defaults Fixture', email, password, role: 'employer' } });
  expect(registration.status()).toBe(201);
  await page.goto(`${origin}/pages/auth.html?api=${origin}`);
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.locator('#login-submit-btn').click();
  await page.waitForURL('**/employer.html*');
  await page.waitForFunction(() => Boolean((window as any).HYT_UI_PREFS));
  const key = 'hyt_ui_prefs_v1';
  const stored = await page.evaluate(key => {
    (window as any).HYT_UI_PREFS.save({ reducedMotion: true });
    return JSON.parse(localStorage.getItem(key) || '{}');
  }, key);
  expect(stored.reducedMotion).toBe(true);
  expect(stored).not.toHaveProperty('pinnedBar');
  await page.goto(`${origin}/pages/courses.html`);
  const bar = page.locator('.landing-nav:visible');
  await bar.locator('#hyt-account-chip').click();
  await expect(bar.locator('[data-pin="saved"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(bar.locator('a[data-bar-key="saved"]')).toBeVisible();
  await expect(bar.locator('[data-pin="bell"]')).toHaveAttribute('aria-pressed', 'true');

  await page.evaluate(key => localStorage.setItem(key, JSON.stringify({ pinnedBar: [] })), key);
  await page.reload();
  await bar.locator('#hyt-account-chip').click();
  await expect(bar.locator('[data-pin="saved"]')).toHaveAttribute('aria-pressed', 'false');
  await expect(bar.locator('a[data-bar-key="saved"]')).toBeHidden();
  await expect(bar.locator('[data-pin="bell"]')).toHaveAttribute('aria-pressed', 'false');
});
