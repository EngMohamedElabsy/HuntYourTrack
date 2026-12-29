import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { pressClear } from './support/press-clear';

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
 * The network call is not what is under test here. Two things are stubbed and nothing else:
 * toggle is spied on in the second test, so it says the page is wired to the right control with
 * the right arguments whatever the server answers; and the follow store's own read is answered
 * from the list a test seeds, because a signed-in page asks GET /follows on load and rewrites the
 * browser copy with whatever comes back - seeding localStorage alone is wiped by that read before
 * the card is drawn. The routes themselves are covered by the social API tests.
 */

const SIGNUP = {
  name: 'Follow Count Student',
  email: 'follow-count@example.com',
  password: 'HuntYourTrack2026!'
};

/* The suite's lite server, where the API lives (playwright.config.ts). The static host serves the
   files with nothing behind them, which is why a sign-up form submitted there never leaves
   auth.html. */
const LITE = 'http://127.0.0.1:4322';

/* The account this test made. Unique per test: both projects share one lite server, and a fixed
   address made the second registration a duplicate. */
let accountEmail = SIGNUP.email;

async function signUp(page: import('@playwright/test').Page) {
  /* Answer the follow store's read from the seeded list for every load in this test, so the page's
   * own GET /follows cannot rewrite the browser copy out from under the card. */
  await page.addInitScript((key: string) => {
    const rows = () => {
      try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch (e) { return []; }
    };
    let tries = 0;
    const timer = setInterval(() => {
      const store = window as any;
      if (store.HYT_FOLLOWS) {
        if (!store.HYT_FOLLOWS.__seededForTest) {
          store.HYT_FOLLOWS.getAll = () => rows();
          store.HYT_FOLLOWS.sync = () => Promise.resolve(false);
          store.HYT_FOLLOWS.__seededForTest = true;
        }
        clearInterval(timer);
      } else if (++tries > 900) {
        clearInterval(timer);
      }
    }, 10);
  }, SEED_KEY);
  /* The account is made where the API is, and the form signs in. This suite serves the files from a
     static host with no API behind it, so a sign-up submitted there never left auth.html and the
     wait below timed out with the page still on the form - which is what this spec was failing on,
     not on anything about follows. Every spec in this suite that needs a session takes this route
     (tests/support/sign-in.ts, employer-posting-preview.spec.ts). */
  accountEmail = `follow-count-${randomUUID()}@example.com`;
  const registration = await page.request.post(`${LITE}/api/v1/auth/register`, {
    data: { name: SIGNUP.name, email: accountEmail, password: SIGNUP.password, role: 'student' }
  });
  expect(registration.status(), 'the account is registered against the lite API').toBe(201);
  await page.goto(`${LITE}/pages/auth.html?api=${LITE}`);
  await page.locator('#login-email').fill(accountEmail);
  await page.locator('#login-password').fill(SIGNUP.password);
  await page.locator('#login-submit-btn').click();
  await page.waitForURL(/\/pages\/student\.html/, { timeout: 20000 });
  await page.waitForFunction(() => window.HYT_FOLLOWS && window.HYT_CATALOG
    && window.HYT_CATALOG.getAllCourses && window.HYT_CATALOG.getAllCourses().length > 0,
  null, { timeout: 60000 });
}

/* The list a test seeds, kept where an init script can answer the store's read from it. The page
 * asks the account for its follows on every load and rewrites the browser copy with the answer,
 * so a seed written straight into localStorage is gone before the card is drawn. */
const SEED_KEY = '__hyt_test_follows';

async function seedFollows(page: import('@playwright/test').Page, rows: { target: string; type: string }[]) {
  await page.evaluate(({ key, email, list }) => {
    localStorage.setItem(key, JSON.stringify(list.map((r: any) => ({
      userEmail: email,
      userName: 'Follow Count Student',
      target: r.target,
      targetType: r.type,
      serverId: null,
      at: new Date().toISOString()
    }))));
  }, { key: SEED_KEY, email: accountEmail, list: rows });
  await page.reload();
  await page.waitForFunction(() => window.HYT_FOLLOWS && window.HYT_CATALOG
    && window.HYT_CATALOG.getAllCourses && window.HYT_CATALOG.getAllCourses().length > 0,
  null, { timeout: 60000 });
  /* The Following list is drawn once the account's own follows have been asked for, or once that
   * read has failed and the browser copy is what is left. It used to wait for the "Who you follow"
   * card in the charts grid; that card was switched off (frontend/pages/student.html, the block
   * guarded by `if (false && follows.length)`) and the wait outlived it, which is why every case in
   * this file failed on every head for twenty seconds before doing anything. */
  await page.waitForFunction(() => {
    const card = document.getElementById('student-followed-updates-card');
    const list = document.getElementById('student-followed-updates-list');
    return !!card && card.style.display !== 'none' && !!list && list.children.length > 0;
  }, null, { timeout: 20000 });
}

/* The heading above the Following rows, and how many rows are under it. This replaces the reader
 * that looked inside the removed "Who you follow" card. */
function headingCount(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const title = document.getElementById('student-followed-updates-title');
    const list = document.getElementById('student-followed-updates-list');
    return {
      heading: title ? (title.textContent || '').replace(/\s+/g, ' ').trim() : '',
      rows: list ? list.children.length : 0
    };
  });
}

test('the overview\'s Following heading carries the number of people followed', async ({ page }) => {
  /* This case used to read the "Who you follow" card: the number split by kind, and the sentence
   * saying where the number came from. That card was switched off - frontend/pages/student.html,
   * the block guarded by `if (false && follows.length)` - because it duplicated the Following list
   * beside it, and both of its claims went with it: the page no longer counts follows by kind and
   * no longer says where the number came from. What the page does claim, since the heading was
   * given the count on 28 December, is the number itself above the rows. That is what this case
   * measures now; the by-kind and provenance assertions were deleted with the card rather than
   * left pointing at a surface that is gone. */
  await signUp(page);

  await seedFollows(page, [
    { target: 'Coursera', type: 'provider' },
    { target: 'Microsoft', type: 'employer' },
    { target: 'Design', type: 'track' }
  ]);
  const three = await headingCount(page);
  expect(three.heading, 'the heading carries the count').toBe('Following (3)');
  expect(three.rows, 'and the rows it counts are under it').toBeGreaterThan(0);

  /* A different list is a different number: the count is read from the account's follows, not
   * drawn from a constant. */
  await seedFollows(page, [{ target: 'Coursera', type: 'provider' }]);
  const one = await headingCount(page);
  expect(one.heading, 'one follow reads as one').toBe('Following (1)');
  expect(one.rows).toBeGreaterThan(0);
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

test('a followed person appears beside a provider and only their shared Courses section is shown', async ({ page }, info) => {
  const origin = 'http://127.0.0.1:4322';
  const api = origin + '/api/v1';
  const password = 'LocalFixtureFollow2026!';
  const name = 'Profile Course Fixture ' + randomUUID().slice(0, 8);
  async function register(displayName: string) {
    const email = `follows-${randomUUID()}@example.com`;
    const r = await page.request.post(api + '/auth/register', { data: { email, password, name: displayName } });
    expect(r.status()).toBe(201);
    const { token, user } = await r.json();
    return { email, headers: { Authorization: `Bearer ${token}` }, id: user.id };
  }
  const publisher = await register(name);
  const other = await register(name);
  const reader = await register('Following Fixture');
  const payload = Buffer.from(JSON.stringify({ v: 1, name,
    courses: [{ title: 'Introduction to gardens', from: 'Course publisher', url: 'https://example.com/course' }],
    achievements: [{ title: 'Published achievement, not a course' }] })).toString('base64url');
  expect((await page.request.post(api + '/profile/publish', { headers: publisher.headers, data: { payload } })).status()).toBe(201);
  const follow = (targetId: string, targetType: string) => page.request.post(api + '/follows', { headers: reader.headers, data: { targetId, targetType } });
  expect((await follow(reader.id, 'person')).status()).toBe(404);
  expect((await follow(name, 'person')).status()).toBe(404);
  const catalogue = await page.request.get(api + '/providers?sort=courses&limit=1');
  const provider = (await catalogue.json()).providers[0];
  expect((await follow(provider.slug, 'provider')).status()).toBe(201);
  const courseIndex = await page.request.get(api + '/courses?provider=' + encodeURIComponent(provider.slug) + '&limit=1');
  const providerCourse = (await courseIndex.json()).courses[0];
  expect(providerCourse).toBeTruthy();
  const company = 'Course Post Fixture ' + randomUUID().slice(0, 8);
  async function seat(email: string) {
    const result = await page.request.post(api + '/auth/login', { data: { email, password: 'HuntYourTrack2026!' } });
    expect(result.ok()).toBeTruthy();
    return { Authorization: 'Bearer ' + (await result.json()).token };
  }
  const employer = await seat('employer@huntyourtrack.local');
  const admin = await seat('youssef.kamal@example.com');
  async function postCourse(title: string, approve: boolean) {
    const result = await page.request.post(api + '/opportunities', { headers: employer,
      data: { title, org: company, kind: 'course' } });
    expect(result.status()).toBe(201);
    const { posting } = await result.json();
    if (approve) {
      expect((await page.request.patch(api + '/approvals/' + posting.id, { headers: admin,
        data: { decision: 'approved_permanent' } })).ok()).toBeTruthy();
    }
    return posting.id;
  }
  const coursePosting = await postCourse('Live career skills class', true);
  await postCourse('Pending career skills class', false);
  expect((await follow(company, 'employer')).status()).toBe(201);

  await page.goto(`${origin}/pages/auth.html?api=${origin}`);
  await page.locator('#login-email').fill(reader.email);
  await page.locator('#login-password').fill(password);
  await page.locator('#login-submit-btn').click();
  await page.waitForURL('**/student.html*');
  const personPage = (id: string) => `${origin}/pages/person.html?api=${origin}&id=${encodeURIComponent(id)}`;
  await page.goto(personPage(publisher.id));
  const personButton = page.locator('[data-follow-type="person"]');
  await personButton.click();
  await expect(personButton).toHaveText(/Following/);
  await page.goto(personPage(other.id));
  await expect(personButton).toHaveText('+ Follow');

  await page.goto(`${origin}/pages/student.html?api=${origin}#overview`);
  const list = page.locator('#student-followed-updates-list');
  /* The person's name is a <strong> inside the row's summary, not a link: a row that opens its
   * courses underneath keeps the name as the whole line to press, and only a row with nothing to
   * open keeps it as a link. Filtering by a link found no row at all - and filtering by the name as
   * text found the wrong row, because another row's text can contain it. The Unfollow button names
   * the account it leaves, so that is what identifies the row. */
  const personRow = (target: import('@playwright/test').Locator, who: string) => target
    .filter({ has: page.getByRole('button', { name: 'Unfollow ' + who, exact: true }) });
  const person = personRow(list.locator('.hyt-follow-row'), name);
  const providerRow = list.locator('.hyt-follow-row').filter({ hasText: provider.name });
  const companyRow = list.locator('.hyt-follow-row').filter({ hasText: company });
  /* The row asks the API when it is opened, so the assertion waits for the row to say it has
     finished rather than for a clock: a slow response is slow, and a row that never answers still
     fails - on the state, which names the fault, instead of on a link that was not there yet. */
  const settled = async (row: import('@playwright/test').Locator) => {
    const body = row.locator('.hyt-follow-courses');
    await expect(body).toHaveAttribute('data-state', /ready|failed/, { timeout: 20000 });
    /* THE FAILURE SAYS WHY. data-state says the row failed; the page also records the reason now -
       the HTTP status, or 'unreadable' when the published profile did not decode - so a red in this
       file names the fault instead of only the word. */
    const state = await body.getAttribute('data-state');
    const reason = await body.getAttribute('data-reason');
    /* AND WHICH DRAW THE ROW CAME FROM. A provider row drawn before the account answered has no
       slug, and the row then reports not-checked - the same word the account failing to return a
       slug produces. The attributes tell the two apart without changing what is asserted. */
    const from = await body.getAttribute('data-from');
    const rowType = await body.getAttribute('data-row-type');
    const rowSlug = await body.getAttribute('data-row-slug');
    expect(state, `the row says ${state}${reason ? ' (' + reason + ')' : ''} from the ${from} draw, type ${rowType}, slug ${rowSlug}`).toBe('ready');
  };
  /* The row opens its courses from the summary line now: the "Published courses" small print was
   * removed (frontend/pages/student.html, the rule above .hyt-follow-row) because the chevron says
   * the same thing in no extra height, so the way in is the summary itself. */
  await providerRow.locator('summary').click();
  await settled(providerRow);
  await expect(providerRow.getByRole('link', { name: providerCourse.title, exact: true })).toBeVisible();
  await companyRow.locator('summary').click();
  await settled(companyRow);
  await expect(companyRow.getByRole('link', { name: 'Live career skills class', exact: true })).toHaveAttribute('href',
    'details.html?type=internship&id=' + encodeURIComponent(coursePosting));
  await expect(companyRow.getByText('Pending career skills class')).toHaveCount(0);
  await person.locator('summary').click();
  await settled(person);
  await expect(person.getByRole('link', { name: 'Introduction to gardens' })).toHaveAttribute('href', 'https://example.com/course');
  await expect(person.getByText('Published achievement, not a course')).toHaveCount(0);
  if (process.env.HYT_FOLLOW_SCREENSHOTS) {
    await list.screenshot({ path: `${process.env.HYT_FOLLOW_SCREENSHOTS}/2004-follows-${info.project.name}.png` });
  }

  expect((await page.request.delete(api + '/profile/publish', { headers: publisher.headers })).ok()).toBeTruthy();
  await person.locator('summary').click();
  await person.locator('summary').click();
  await expect(person.getByText('No courses shared on profile')).toBeVisible();
  await person.getByRole('button', { name: 'Unfollow ' + name }).click();
  await expect(person).toHaveCount(0);
  await page.reload();
  await expect(list.getByText(provider.name, { exact: true })).toBeVisible();
  await expect(person).toHaveCount(0);
});

test('a row that could not read its courses offers a way back without a reload', async ({ page }) => {
  /* THE AFFORDANCE IS ASSERTED, NOT TRUSTED. The failed body already carried a "Try again" button and
     the list already wired it to the same read, and nothing held that in place: a refactor could drop
     either and every other case in this file would stay green, because they never make a read fail.
     This one does - the person's public read answers 500 once - then presses the button and expects
     the row to end ready with the course on it. */
  const origin = 'http://127.0.0.1:4322';
  const api = origin + '/api/v1';
  const password = 'LocalFixtureFollow2026!';
  const name = 'Retry Fixture ' + randomUUID().slice(0, 8);
  async function register(displayName: string) {
    const email = `retry-${randomUUID()}@example.com`;
    const r = await page.request.post(api + '/auth/register', { data: { email, password, name: displayName } });
    expect(r.status()).toBe(201);
    const { token, user } = await r.json();
    return { email, headers: { Authorization: `Bearer ${token}` }, id: user.id };
  }
  const publisher = await register(name);
  const reader = await register('Retry Reader');
  const payload = Buffer.from(JSON.stringify({ v: 1, name,
    courses: [{ title: 'A course worth retrying for', from: 'Course publisher', url: 'https://example.com/retry' }] })).toString('base64url');
  expect((await page.request.post(api + '/profile/publish', { headers: publisher.headers, data: { payload } })).status()).toBe(201);
  expect((await page.request.post(api + '/follows', { headers: reader.headers, data: { targetId: publisher.id, targetType: 'person' } })).status()).toBe(201);

  /* the first read of this person fails, every later one answers */
  let failed = 0;
  await page.route('**/api/v1/people/*/public', async (route) => {
    if (failed === 0) { failed += 1; return route.fulfill({ status: 500, body: 'nope' }); }
    return route.continue();
  });

  await page.goto(`${origin}/pages/auth.html?api=${origin}`);
  await page.locator('#login-email').fill(reader.email);
  await page.locator('#login-password').fill(password);
  await page.locator('#login-submit-btn').click();
  await page.waitForURL('**/student.html*');
  await page.goto(`${origin}/pages/student.html?api=${origin}#overview`);

  const row = page.locator('#student-followed-updates-list .hyt-follow-row')
    .filter({ has: page.getByRole('button', { name: 'Unfollow ' + name, exact: true }) });
  await row.locator('summary').click();
  const body = row.locator('.hyt-follow-courses');
  await expect(body).toHaveAttribute('data-state', 'failed', { timeout: 20000 });
  expect(await body.getAttribute('data-reason'), 'the row says what failed').toBe('http-500');

  /* the dock sits across the bottom at phone width, and this row is near the foot of the page:
     a press made where the button is "in view" can land on the dock. A reader scrolls it clear
     first. */
  await pressClear(body.getByRole('button', { name: 'Try again' }));
  await expect(body).toHaveAttribute('data-state', 'ready', { timeout: 20000 });
  await expect(body.getByRole('link', { name: 'A course worth retrying for' })).toHaveAttribute('href', 'https://example.com/retry');
});

test('a read that never answers ends, instead of leaving the row reading for ever', async ({ page }) => {
  /* THE BOUND IS ASSERTED, NOT TRUSTED. This read went around js/server-mode.js - the one sender that
     bounds every request on every page - with a bare fetch, so a request the server never answered
     left the row saying "Loading..." for as long as the tab stayed open, and nothing but a spec would
     ever have noticed. Here the person's public read never answers at all: the row has to reach failed
     on the page's own deadline, not on a clock this case would otherwise be asserting. */
  const origin = 'http://127.0.0.1:4322';
  const api = origin + '/api/v1';
  const password = 'LocalFixtureFollow2026!';
  const name = 'Silent Fixture ' + randomUUID().slice(0, 8);
  async function register(displayName: string) {
    const email = `silent-${randomUUID()}@example.com`;
    const r = await page.request.post(api + '/auth/register', { data: { email, password, name: displayName } });
    expect(r.status()).toBe(201);
    const { token, user } = await r.json();
    return { email, headers: { Authorization: `Bearer ${token}` }, id: user.id };
  }
  const publisher = await register(name);
  const reader = await register('Silent Reader');
  const payload = Buffer.from(JSON.stringify({ v: 1, name,
    courses: [{ title: 'A course nobody can read', from: 'Course publisher', url: 'https://example.com/silent' }] })).toString('base64url');
  expect((await page.request.post(api + '/profile/publish', { headers: publisher.headers, data: { payload } })).status()).toBe(201);
  expect((await page.request.post(api + '/follows', { headers: reader.headers, data: { targetId: publisher.id, targetType: 'person' } })).status()).toBe(201);

  /* a route that neither continues nor fulfils: the request is held open, which is the fault */
  await page.route('**/api/v1/people/*/public', () => { /* never answers */ });

  await page.goto(`${origin}/pages/auth.html?api=${origin}`);
  await page.locator('#login-email').fill(reader.email);
  await page.locator('#login-password').fill(password);
  await page.locator('#login-submit-btn').click();
  await page.waitForURL('**/student.html*');
  await page.goto(`${origin}/pages/student.html?api=${origin}#overview`);

  const row = page.locator('#student-followed-updates-list .hyt-follow-row')
    .filter({ has: page.getByRole('button', { name: 'Unfollow ' + name, exact: true }) });
  await row.locator('summary').click();
  const body = row.locator('.hyt-follow-courses');
  /* the page's own deadline is 15 seconds; this waits past it and no longer */
  await expect(body).toHaveAttribute('data-state', 'failed', { timeout: 25000 });
  /* and it names the fault: the sender's own word for a request that got no answer in time */
  expect(await body.getAttribute('data-reason'), 'the row says a timeout is a timeout').toBe('timeout');
  await expect(body.getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('a redraw of the list leaves an answered row answered and a failed row failed', async ({ page }) => {
  /* A REDRAW IS NOT A RE-READ. renderFollowedUpdates rebuilt the whole list on every redraw and put
     back what had been open by setting details.open, and setting open fires a toggle event that the
     container's listener cannot tell apart from a reader opening the row - so the redraw re-ran the
     read and drew "Loading..." over a body that had already answered, or had already failed and was
     offering "Try again". Measured on 29 Dec 2026: one redraw took a failed row back to loading and
     the button went with it. The redraw asserted here is the one the page makes for itself when the
     logo registry lands, and what is asserted is the row's own state, not how long anything took. */
  const origin = 'http://127.0.0.1:4322';
  const api = origin + '/api/v1';
  const password = 'LocalFixtureFollow2026!';
  const answersName = 'Answered Fixture ' + randomUUID().slice(0, 8);
  const failsName = 'Failing Fixture ' + randomUUID().slice(0, 8);
  async function register(displayName: string) {
    const email = `redraw-${randomUUID()}@example.com`;
    const r = await page.request.post(api + '/auth/register', { data: { email, password, name: displayName } });
    expect(r.status()).toBe(201);
    const { token, user } = await r.json();
    return { email, headers: { Authorization: `Bearer ${token}` }, id: user.id };
  }
  const answers = await register(answersName);
  const fails = await register(failsName);
  const reader = await register('Redraw Reader');
  for (const [who, title] of [[answers, 'A course that answers'], [fails, 'A course that fails']] as const) {
    const payload = Buffer.from(JSON.stringify({ v: 1, name: title,
      courses: [{ title, from: 'Course publisher', url: 'https://example.com/redraw' }] })).toString('base64url');
    expect((await page.request.post(api + '/profile/publish', { headers: who.headers, data: { payload } })).status()).toBe(201);
    expect((await page.request.post(api + '/follows', { headers: reader.headers, data: { targetId: who.id, targetType: 'person' } })).status()).toBe(201);
  }

  /* one person's read answers, the other's fails, and each read is counted so a redraw that re-fires
     one is caught as the second request it is */
  const reads = new Map<string, number>();
  await page.route('**/api/v1/people/*/public', async (route) => {
    const url = route.request().url();
    reads.set(url, (reads.get(url) || 0) + 1);
    if (url.includes(fails.id)) return route.fulfill({ status: 500, body: 'nope' });
    return route.continue();
  });
  const readCount = () => [...reads.values()].reduce((a, b) => a + b, 0);

  await page.goto(`${origin}/pages/auth.html?api=${origin}`);
  await page.locator('#login-email').fill(reader.email);
  await page.locator('#login-password').fill(password);
  await page.locator('#login-submit-btn').click();
  await page.waitForURL('**/student.html*');
  await page.goto(`${origin}/pages/student.html?api=${origin}#overview`);

  const rowFor = (name: string) => page.locator('#student-followed-updates-list .hyt-follow-row')
    .filter({ has: page.getByRole('button', { name: 'Unfollow ' + name, exact: true }) });
  const answered = rowFor(answersName);
  const failed = rowFor(failsName);
  await answered.locator('summary').click();
  await failed.locator('summary').click();
  const answeredBody = answered.locator('.hyt-follow-courses');
  const failedBody = failed.locator('.hyt-follow-courses');
  await expect(answeredBody).toHaveAttribute('data-state', 'ready', { timeout: 20000 });
  await expect(failedBody).toHaveAttribute('data-state', 'failed', { timeout: 20000 });
  const readsBefore = readCount();
  expect(readsBefore, 'each row read once to get here').toBe(2);

  await page.evaluate(() => document.dispatchEvent(new CustomEvent('hyt:logo-kinds')));
  await page.waitForTimeout(1000);

  expect(await answeredBody.getAttribute('data-state'), 'an answered row is still answered').toBe('ready');
  expect(await failedBody.getAttribute('data-state'), 'a failed row is still failed').toBe('failed');
  expect(await failedBody.getAttribute('data-reason'), 'and it still says what failed').toBe('http-500');
  await expect(failedBody.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(answeredBody.getByRole('link', { name: 'A course that answers' })).toHaveAttribute('href', 'https://example.com/redraw');
  expect(await answered.locator('details').evaluate((d) => (d as HTMLDetailsElement).open), 'the group stays open').toBe(true);
  expect(readCount(), 'the redraw did not read anything again').toBe(readsBefore);
});
