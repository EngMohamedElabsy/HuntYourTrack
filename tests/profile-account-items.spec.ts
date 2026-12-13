import { test, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const origin = process.env.HYT_PROFILE_TEST_ORIGIN || 'http://127.0.0.1:4322';
const api = origin + '/api/v1';
const pageUrl = (name: string) => `${origin}/pages/${name}.html?api=${encodeURIComponent(origin)}`;
const password = 'LocalBrowserFixture1!';

test('private profile items follow the account without changing a published snapshot', async ({ page, browser }) => {
  const email = `profile-items-${randomUUID()}@example.com`;
  const post = await page.request.post(api + '/auth/register', { data: { email, password, name: 'Profile Fixture', role: 'student' } });
  expect(post.status()).toBe(201);
  const { token } = await post.json();
  const headers = { Authorization: `Bearer ${token}` };
  const snapshot = Buffer.from(JSON.stringify({ v: 1, name: 'Profile Fixture' })).toString('base64url');
  const published = await page.request.post(api + '/profile/publish', { headers, data: { payload: snapshot } });
  expect(published.status()).toBe(201);
  const { id } = await published.json();
  const privateTitle = 'Private robotics achievement';
  const certTitle = 'Private training certificate';

  async function signIn(p: Page) {
    await p.goto(pageUrl('auth'));
    await p.locator('#login-email').fill(email);
    await p.locator('#login-password').fill(password);
    await p.locator('#login-submit-btn').click();
    await p.waitForURL('**/student.html*');
    await p.goto(pageUrl('profile'));
  }

  await signIn(page);
  for (const [kind, title] of [['achievements', privateTitle], ['certificates', certTitle]]) {
    await page.locator('#pf-add-type').selectOption(kind);
    await page.locator('#pf-add-title').fill(title);
    await page.locator('#pf-add-year').fill('2025');
    await page.locator('#pf-add-form button[type=submit]').click();
    await expect(page.locator('#pf-add-status')).toContainText('Added to your account');
  }
  const publicResult = await page.request.get(api + '/profiles/' + id);
  expect(publicResult.status()).toBe(200);
  expect(await publicResult.json()).toMatchObject({ payload: snapshot, achievements: [] });
  const signedInToken = await page.evaluate(() => sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token'));
  expect((await page.request.post(api + '/auth/logout', { headers: { Authorization: `Bearer ${signedInToken}` } })).status()).toBe(200);
  const fresh = await browser.newContext();
  try {
    const another = await fresh.newPage();
    await signIn(another);
    await expect(another.getByText(privateTitle, { exact: true })).toBeVisible();
    await expect(another.getByText(certTitle, { exact: true })).toBeVisible();
    await another.getByRole('button', { name: 'Remove ' + privateTitle }).click();
    await expect(another.getByText(privateTitle, { exact: true })).toHaveCount(0);
    await another.reload();
    await expect(another.getByText(certTitle, { exact: true })).toBeVisible();
    await expect(another.getByText(privateTitle, { exact: true })).toHaveCount(0);
  } finally {
    await fresh.close();
  }
});
