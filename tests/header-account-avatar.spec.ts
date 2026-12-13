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

/* The photo has to be the chip's FIRST face, not a swap the account read performs a moment later.
 *
 * The assertion above retries the attribute, so it passes on the old behaviour: the chip drew the
 * letter, the read answered, and the photo replaced it. On a slow connection that swap is a
 * visible flicker on every load of every workspace page.
 *
 * Here every answer from the API is held for three seconds, and the photo must be on the chip
 * before any account answer has arrived. The only place it can have come from then is the session
 * the browser already holds. /api/v1/ping is excluded: it carries no account and the shell waits
 * on it before drawing. */
test('the workspace chip carries the photo before the account read answers', async ({ page }) => {
  const email = `header-first-paint-${randomUUID()}@example.com`;
  const password = 'LocalBrowserFixture1!';
  const result = await page.request.post(api + '/auth/register', { data: { name: 'First Paint Fixture', email, password } });
  expect(result.status()).toBe(201);
  const { token } = await result.json();
  expect((await page.request.patch(api + '/auth/profile', { headers: { Authorization: `Bearer ${token}` }, data: { avatarUrl: image } })).status()).toBe(200);

  await page.goto(`${origin}/pages/auth.html?api=${origin}`);
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.locator('#login-submit-btn').click();
  await page.waitForURL('**/student.html*');

  /* A page of its own, so the counts below belong to this load and not to the one that signed in. */
  const cold = await page.context().newPage();
  let accountAnswers = 0;
  cold.on('response', (response) => {
    const url = response.url();
    if (url.includes('/api/v1/') && !url.includes('/api/v1/ping')) accountAnswers += 1;
  });
  await cold.route('**/api/v1/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await route.continue().catch(() => {});
  });

  await cold.goto(`${origin}/pages/student.html?api=${origin}`, { waitUntil: 'domcontentloaded' });
  const chip = cold.locator('#hyt-ws-avatar-box');
  await expect(chip.locator('img')).toHaveAttribute('src', image, { timeout: 1500 });
  expect(accountAnswers, 'the photo cannot have come from the account read').toBe(0);
});
