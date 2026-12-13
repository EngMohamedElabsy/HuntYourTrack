import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const origin = 'http://127.0.0.1:4322';
const api = origin + '/api/v1';
const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZ1sAAAAASUVORK5CYII=';

test('home and workspace chips show the saved account photo with an initials fallback', async ({ page }, info) => {
  const email = `header-avatar-${randomUUID()}@example.com`;
  const password = 'LocalBrowserFixture1!';
  const result = await page.request.post(api + '/auth/register', { data: { name: 'Avatar Fixture', email, password } });
  expect(result.status()).toBe(201);
  const { token } = await result.json();
  const headers = { Authorization: `Bearer ${token}` };
  const update = (avatarUrl: string) => page.request.patch(api + '/auth/profile', { headers, data: { avatarUrl } });
  expect((await update(image)).status()).toBe(200);

  await page.goto(`${origin}/pages/auth.html?api=${origin}`);
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.locator('#login-submit-btn').click();
  await page.waitForURL('**/student.html*');
  const workspace = page.locator('#hyt-ws-avatar-box');
  await expect(workspace.locator('img')).toHaveAttribute('src', image);
  await expect.poll(() => workspace.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);

  const home = `${origin}/?api=${origin}`;
  await page.goto(home);
  const chip = page.locator(info.project.name === 'mobile' ? '#nav-account-mount .user-avatar-circle' : '#hyt-ws-avatar-box');
  await expect(chip.locator('img')).toBeVisible();
  await expect(chip.locator('img')).toHaveAttribute('src', image);
  if (process.env.HYT_AVATAR_SCREENSHOTS) await chip.screenshot({ path: `${process.env.HYT_AVATAR_SCREENSHOTS}/${info.project.name}-account-avatar.png` });
  await expect((await update('data:image/png;base64,AAAA')).status()).toBe(200);
  await page.evaluate(async () => { await (window as any).HYT_API.me(); });
  await page.goto(home);
  await expect(chip).toHaveText('A');
  await expect(chip.locator('img')).toHaveCount(0);
});
