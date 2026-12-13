import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const origin = 'http://127.0.0.1:4322';

test('a long account name and long workspace title do not force horizontal scroll', async ({ page }) => {
  test.setTimeout(60000);
  const email = `header-width-${randomUUID()}@example.com`;
  const password = 'LocalBrowserFixture1!';
  const register = await page.request.post(`${origin}/api/v1/auth/register`, { data: { name: 'Header Fixture', email, password, role: 'employer' } });
  expect(register.status()).toBe(201);
  await page.goto(`${origin}/pages/auth.html?api=${origin}`);
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.locator('#login-submit-btn').click();
  await page.waitForURL('**/employer.html*');
  await page.evaluate(() => {
    const key = 'hyt_ui_prefs_v1';
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) || '{}'), pinnedBar: ['saved', 'bell', 'dashboard', 'settings'] }));
  });
  await page.reload();
  await expect(page.locator('#hyt-ws-profile-chip')).toBeVisible();
  for (const width of [900, 768, 640]) {
    await page.setViewportSize({ width, height: 850 });
    const reading = await page.evaluate(() => {
      const name = document.getElementById('hyt-ws-user-name')!;
      name.textContent = 'AnExceptionallyLongUnbrokenAccountNameThatMustNeverWidenTheWorkspaceHeader';
      const title = document.querySelector('h1');
      if (title) title.textContent = 'Employer catalogue review across all accounts and programme records';
      const bar = document.querySelector('.hyt-ws-topbar-inner')!;
      const bounds = bar.getBoundingClientRect();
      const controls = [...bar.querySelectorAll('.hyt-ws-user-cluster > .nav-util-btn, #hyt-ws-profile-chip, #hyt-bar-pins, .hyt-notif-wrap')]
        .map(node => node.getBoundingClientRect()).filter(rect => rect.width > 0);
      return { document: document.documentElement.scrollWidth, inside: controls.every(rect => rect.right <= bounds.right && rect.left >= bounds.left) };
    });
    expect(reading).toEqual({ document: width, inside: true });
  }
});
