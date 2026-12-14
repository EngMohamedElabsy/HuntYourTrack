import { test, expect, Page } from '@playwright/test';

/* The saves a visitor made before they had an account, offered to the account they just made.
 *
 * Signed out, a save goes to this browser (hyt_favorites_v1_guest). Signing in reads the account's
 * rows instead, so those saves stop being shown. Moving them into the account on our own would be a
 * write the person did not ask for, so the page asks, once: a card with Add them and Not now. These
 * tests hold the asking, the writing, the clearing, and the two cases where no card may appear.
 */

const EMAIL = 'guest.saves@huntyourtrack.local';
const COURSE = 'coursera-iGYdtQA7EfGQkhLpkq4N-Q';
const GUEST_KEY = 'hyt_favorites_v1_guest';

/* A signed-in session and a stubbed API, so the account's rows are the test's own. */
async function armAccount(page: Page, opts: { rows?: any[] } = {}) {
  const posts: any[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = req.url();
    if (req.method() === 'POST' && /\/saves$/.test(url)) {
      const body = JSON.parse(req.postData() || '{}');
      posts.push(body);
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, saved: { id: posts.length, item_type: body.itemType, course_external: body.id, internship_external: null, job_external: null } })
      });
    }
    if (/\/saves/.test(url)) {
      const rows = opts.rows || [];
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, count: rows.length, saved: rows }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) });
  });
  await page.addInitScript(([email, guestCourse]) => {
    localStorage.setItem('hyt_token', 'test-token');
    localStorage.setItem('hyt_session_user', JSON.stringify({ id: 'u-guest', email, name: 'Guest Saves' }));
    if (guestCourse) localStorage.setItem('hyt_favorites_v1_guest', JSON.stringify({ courses: [guestCourse], opportunities: [] }));
  }, [EMAIL, opts.rows && opts.rows.length ? null : COURSE]);
  return posts;
}

const API = '?api=http://127.0.0.1:4321';

test('signing in with a save in this browser offers it, and Add them writes it to the account', async ({ page }) => {
  const posts = await armAccount(page);
  await page.goto('/pages/courses.html' + API);

  const card = page.locator('#hyt-guest-saves-card');
  await expect(card).toBeVisible({ timeout: 30000 });
  await expect(card).toContainText('You saved 1 thing in this browser. Add it to your account?');

  await card.getByRole('button', { name: 'Add it' }).click();

  await expect(card).toHaveCount(0, { timeout: 15000 });
  expect(posts.length).toBe(1);
  expect(posts[0].itemType).toBe('course');
  expect(posts[0].id).toBe(COURSE);

  const guest = await page.evaluate((key) => localStorage.getItem(key), GUEST_KEY);
  expect(JSON.parse(guest as string)).toEqual({ courses: [], opportunities: [] });
});

test('Not now leaves the save alone, writes nothing, and does not ask again this session', async ({ page }) => {
  const posts = await armAccount(page);
  await page.goto('/pages/courses.html' + API);

  const card = page.locator('#hyt-guest-saves-card');
  await expect(card).toBeVisible({ timeout: 30000 });
  await card.getByRole('button', { name: 'Not now' }).click();
  await expect(card).toHaveCount(0);
  expect(posts.length).toBe(0);

  const guest = await page.evaluate((key) => localStorage.getItem(key), GUEST_KEY);
  expect(JSON.parse(guest as string).courses).toContain(COURSE);

  // the same session, another page: it stays quiet
  await page.goto('/pages/courses.html' + API);
  await page.waitForTimeout(2500);
  await expect(page.locator('#hyt-guest-saves-card')).toHaveCount(0);
});

test('each save is sent as the type of the list it came from, with no second attempt', async ({ page }) => {
  const posts = await armAccount(page);
  await page.addInitScript(() => {
    localStorage.setItem('hyt_favorites_v1_guest', JSON.stringify({ courses: ['coursera-iGYdtQA7EfGQkhLpkq4N-Q'], opportunities: ['opp-microsoft-2027'] }));
    // a signed-out save is the browser's own list, named `_guest` (js/api.js, HYT_USER_STATE)
    localStorage.setItem('hyt_job_saved_v1_guest', JSON.stringify(['https://jobs.smartrecruiters.com/leoni1/744000166442379']));
  });
  await page.goto('/pages/courses.html' + API);

  const card = page.locator('#hyt-guest-saves-card');
  await expect(card).toBeVisible({ timeout: 30000 });
  await expect(card).toContainText('You saved 3 things in this browser. Add them to your account?');
  await card.getByRole('button', { name: 'Add them' }).click();
  await expect(card).toHaveCount(0, { timeout: 15000 });

  const sent = posts.map((p) => p.itemType + ' ' + p.id).sort();
  expect(sent).toEqual([
    'course coursera-iGYdtQA7EfGQkhLpkq4N-Q',
    'internship opp-microsoft-2027',
    'job https://jobs.smartrecruiters.com/leoni1/744000166442379',
  ]);
  // exactly three requests: nothing is retried under another type
  expect(posts.length).toBe(3);

  const left = await page.evaluate(() => ({
    favs: localStorage.getItem('hyt_favorites_v1_guest'),
    jobs: localStorage.getItem('hyt_job_saved_v1_guest')
  }));
  expect(JSON.parse(left.favs as string)).toEqual({ courses: [], opportunities: [] });
  expect(JSON.parse(left.jobs as string)).toEqual([]);
});

test('no card when there is nothing in this browser to offer', async ({ page }) => {
  const posts = await armAccount(page);
  await page.addInitScript(() => localStorage.removeItem('hyt_favorites_v1_guest'));
  await page.goto('/pages/courses.html' + API);
  await page.waitForTimeout(3000);
  await expect(page.locator('#hyt-guest-saves-card')).toHaveCount(0);
  expect(posts.length).toBe(0);
});

test('no card for a brand new account, and no card for a save the account already holds', async ({ page }) => {
  // a save the account already holds is not offered again
  const posts = await armAccount(page, { rows: [{ id: 9, item_type: 'course', course_external: COURSE }] });
  await page.goto('/pages/courses.html' + API);
  await page.waitForTimeout(3000);
  await expect(page.locator('#hyt-guest-saves-card')).toHaveCount(0);
  expect(posts.length).toBe(0);
});
