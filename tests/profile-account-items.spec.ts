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

/* A repaint must not take the words out of a person's hands.
 *
 * On a phone link the account read answers after the page is already drawn and usable, and the
 * page redrew itself around the answer: the add form was replaced, the title the student had just
 * typed went with it, and the submit answered "Give it a title first." - the page blaming the
 * person for what the page did. This test is that link: only the account read is held, the title is
 * typed into the form that is on screen, and the answer is allowed to land before the submit. */
test('a title typed while the account read is still in flight survives the redraw', async ({ page }) => {
  const email = `profile-repaint-${randomUUID()}@example.com`;
  const post = await page.request.post(api + '/auth/register', { data: { email, password, name: 'Repaint Fixture', role: 'student' } });
  expect(post.status()).toBe(201);
  const { token } = await post.json();
  await page.goto(pageUrl('auth'));
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.locator('#login-submit-btn').click();
  await page.waitForURL('**/student.html*');

  /* the slow link, not a slow runner: one request is held, so the form is on screen and enabled
     while the answer that repaints the page is still in flight */
  await page.route('**/api/v1/auth/me', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    await route.continue();
  });
  const answered = page.waitForResponse(
    (res) => new URL(res.url()).pathname === '/api/v1/auth/me' && res.request().method() === 'GET',
    { timeout: 20000 },
  );
  await page.goto(pageUrl('profile'));

  const typedTitle = 'Typed while the account read was in flight';
  const title = page.locator('#pf-add-title');
  await title.waitFor({ state: 'visible' });
  await page.locator('#pf-add-type').selectOption('achievements');
  await title.fill(typedTitle);
  await expect(title, 'the title is in the box the person is looking at').toHaveValue(typedTitle);

  await answered;
  await page.waitForTimeout(300);
  await expect(title, 'the redraw kept the title the person typed').toHaveValue(typedTitle);

  await page.locator('#pf-add-form button[type=submit]').click();
  await expect(page.locator('#pf-add-status')).toContainText('Added to your account');
  const rows = await page.request.get(api + '/achievements', { headers: { Authorization: `Bearer ${token}` } });
  expect(rows.status()).toBe(200);
  const body = await rows.json();
  expect((body.achievements || []).map((row: any) => row.title), 'the row the person added is on the account').toContain(typedTitle);
});
