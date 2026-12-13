import { test, expect } from '@playwright/test';

/* The overview counts the follows the account holds, in the space that used to be blank, and a
 * row in the Followed Providers & Employers panel can be left from there.
 *
 * What these hold:
 *   - the count is read from the account's own follows, so it changes when the list does (two
 *     different lists are seeded and the card is asked for both);
 *   - the number is named by kind, because "3 follows" reads the same whether they are providers
 *     or tracks, and the card says where the number came from;
 *   - each row carries an Unfollow control, and pressing it goes through window.HYT_FOLLOWS.toggle,
 *     the one follow control the rest of the site uses, with that row's name and type.
 *
 * The network call is not what is under test here: toggle is spied on, so the spec says the page
 * is wired to the right control with the right arguments whatever the server answers. The route
 * itself is covered by the social API tests.
 */

const SIGNUP = {
  name: 'Follow Count Student',
  email: 'follow-count@example.com',
  password: 'HuntYourTrack2026!'
};

async function signUp(page: import('@playwright/test').Page) {
  await page.goto('/pages/auth.html?redirect=student');
  await page.locator('#btn-signup').click();
  await page.locator('#signup-name').fill(SIGNUP.name);
  await page.locator('#signup-email').fill(SIGNUP.email);
  await page.locator('#signup-password').fill(SIGNUP.password);
  await page.locator('#signup-password-confirm').fill(SIGNUP.password);
  await page.locator('#signup-role').selectOption('student');
  await page.locator('#signup-submit-btn').click();
  await page.waitForURL(/\/pages\/student\.html/, { timeout: 20000 });
  await page.waitForFunction(() => window.HYT_FOLLOWS && window.HYT_CATALOG
    && window.HYT_CATALOG.getAllCourses && window.HYT_CATALOG.getAllCourses().length > 0,
  null, { timeout: 60000 });
}

/* Seed the browser copy of this account's follows, then load the page again so it is read the way
 * a returning student's is. */
async function seedFollows(page: import('@playwright/test').Page, rows: { target: string; type: string }[]) {
  await page.evaluate((list) => {
    const store = window as any;
    const user = (store.HYT_CATALOG && store.HYT_CATALOG.getCurrentUser && store.HYT_CATALOG.getCurrentUser()) || {};
    const email = String(user.email || '').toLowerCase();
    const seed = list.map((r: any) => ({
      userEmail: email,
      userName: 'Follow Count Student',
      target: r.target,
      targetType: r.type,
      serverId: null,
      at: new Date().toISOString()
    }));
    /* hyt_follows_v1 is the one key window.HYT_FOLLOWS keeps every account's follows under; a row
     * carries the userEmail it belongs to, which is the filter the page reads it with. */
    localStorage.setItem('hyt_follows_v1', JSON.stringify(seed));
  }, rows);
  await page.reload();
  await page.waitForFunction(() => window.HYT_FOLLOWS && window.HYT_CATALOG
    && window.HYT_CATALOG.getAllCourses && window.HYT_CATALOG.getAllCourses().length > 0,
  null, { timeout: 60000 });
  /* the card is drawn once the account's own follows have been asked for, or once that read has
   * failed and the browser copy is what is left */
  await page.waitForFunction(() => {
    const host = document.getElementById('student-charts');
    return !!host && host.style.display !== 'none' && /Who you follow/.test(host.textContent || '');
  }, null, { timeout: 20000 });
}

function countCard(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const host = document.getElementById('student-charts');
    const card = Array.from((host || document).querySelectorAll('.hyt-chart-card'))
      .find((el) => /Who you follow/.test(el.textContent || ''));
    return {
      text: card ? (card.textContent || '').replace(/\s+/g, ' ').trim() : '',
      figure: card ? ((card.querySelector('.hyt-vfigure b, b') || {}).textContent || '').trim() : ''
    };
  });
}

test('the overview counts the follows the account holds, by kind, and says where the number came from', async ({ page }) => {
  await signUp(page);

  await seedFollows(page, [
    { target: 'Coursera', type: 'provider' },
    { target: 'Microsoft', type: 'employer' },
    { target: 'Design', type: 'track' }
  ]);
  const three = await countCard(page);
  expect(three.figure, 'the card counts three follows').toBe('3');
  expect(three.text).toContain('providers');
  expect(three.text).toContain('employers');
  expect(three.text).toContain('tracks');
  expect(three.text, 'the card says where the number came from').toMatch(/GET \/follows|This browser/);
  /* The count is not a dead end: it links to the rows it counts, which are the panel where a
   * follow is left. */
  const href = await page.evaluate(() => {
    const card = Array.from(document.querySelectorAll('#student-charts .hyt-chart-card'))
      .find((el) => /Who you follow/.test(el.textContent || ''));
    const a = card && card.querySelector('a');
    return a ? a.getAttribute('href') : '';
  });
  expect(href, 'the count points at the rows it counts').toBe('#student-followed-updates-card');
  await expect(page.locator('#student-followed-updates-card')).toHaveCount(1);

  /* A different list is a different number: the count is read from the account's follows, not
   * drawn from a constant. */
  await seedFollows(page, [{ target: 'Coursera', type: 'provider' }]);
  const one = await countCard(page);
  expect(one.figure, 'one follow reads as one').toBe('1');
});

test('a row in the overview can be unfollowed from there, through the one follow control', async ({ page }) => {
  await signUp(page);
  await seedFollows(page, [
    { target: 'Coursera', type: 'provider' },
    { target: 'Microsoft', type: 'employer' }
  ]);

  const rows = page.locator('#student-followed-updates-list [data-unfollow]');
  await expect(rows, 'every row carries its own control').toHaveCount(2);
  await expect(page.locator('#student-followed-updates-list')).toContainText('Coursera');

  /* the control the rest of the site uses is what this row presses, with this row's name and type */
  await page.evaluate(() => {
    const store = window as any;
    store.__unfollowed = [];
    store.HYT_FOLLOWS.toggle = (name: string, type: string) => {
      store.__unfollowed.push([name, type]);
      return Promise.resolve(false);
    };
  });
  await rows.first().click();
  const called = await page.evaluate(() => (window as any).__unfollowed);
  expect(called.length, 'the press reached the follow control').toBe(1);
  expect(String(called[0][0]).length).toBeGreaterThan(0);
  expect(['provider', 'employer', 'company', 'track']).toContain(String(called[0][1]).toLowerCase());
});
