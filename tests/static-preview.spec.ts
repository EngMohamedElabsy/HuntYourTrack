import { test, expect } from '@playwright/test';

/* The static build: a demo session, kept in this browser.
 *
 * What this file used to hold was the opposite contract: no server, so no session, and every
 * surface refused with one sentence. That was honest and it was also a dead end - a visitor
 * could not sign in, save or apply on the deployed site, which are the three things the product
 * is for. The contract now is a real sign-in, a real saved list and a real application, kept in
 * localStorage by frontend/js/local-api.js, with nothing leaving the browser.
 *
 * What these tests hold, in order:
 *   - the whole flow works at both project widths: sign up, land signed in, save a course and an
 *     internship, reload and still see both, apply and see it listed, sign out and be signed out;
 *   - not one call reaches the network while that happens;
 *   - the notice says demo session, and the route to the real backend is behind Details;
 *   - the storage is one namespaced key, it survives a reload and a second tab, and it holds no
 *     plain password;
 *   - a corrupt document starts clean instead of throwing;
 *   - a page with a server behind it never touches the adapter: the call goes over the network;
 *   - with storage blocked there is no session to keep, and the old static contract still holds.
 */

const DEMO_KEY = 'hyt_demo_v1';
const DEMO_LINE = 'Demo session - what you save stays in this browser.';
/* With storage blocked the page says the browser is not keeping a session, because that is what is
   true there; the older line named the server, which is the one thing the page cannot know when the
   browser refused to store anything (frontend/js/api-required.js, NO_SESSION_LINE). */
const STATIC_LINE = 'This browser is not keeping a session, so nothing here can be saved.';
const READ_ONLY_LINE = 'Read-only: shipped data, no server. Writes are off.';
const LITE = 'http://127.0.0.1:4322';

function watchApi(page: import('@playwright/test').Page) {
  const seen: string[] = [];
  page.on('request', (request) => {
    if (!request.url().includes('/api/v1/')) return;
    /* api-config.js asks its own origin for /ping before it decides whether a server is behind
       the page. On a plain file server that answer is a 404, and that probe is the only thing
       allowed to leave: it is how the page finds out there is nothing to call. /health stays
       allowed too, because it is what the probe used to ask and the admin health block still
       reads it for the per-dependency report. */
    if (request.url().includes('/api/v1/ping')) return;
    if (request.url().includes('/api/v1/health')) return;
    seen.push(request.method() + ' ' + request.url());
  });
  return seen;
}

test('a visitor signs up, saves, applies, reloads and signs out, and no call leaves the browser', async ({ page }) => {
  const calls = watchApi(page);

  await page.goto('/pages/auth.html?redirect=student');
  expect(await page.evaluate(() => (window as any).HYT_API_CONFIG.useServer)).toBe(false);
  expect(await page.evaluate(() => (window as any).HYT_LOCAL_API.active())).toBe(true);

  // Create the account, in the card the page already shows.
  await page.locator('#btn-signup').click();
  await page.locator('#signup-name').fill('Amina Demo');
  await page.locator('#signup-email').fill('amina.demo@example.com');
  await page.locator('#signup-password').fill('HuntYourTrack2026!');
  await page.locator('#signup-password-confirm').fill('HuntYourTrack2026!');
  await page.locator('#signup-role').selectOption('student');
  await page.locator('#signup-submit-btn').click();

  // The dashboard, signed in: the account's own name, no read-only bar, no gate.
  await page.waitForURL(/\/pages\/student\.html/, { timeout: 15000 });
  await expect(page.locator('h1').first()).toContainText('Amina Demo');
  await expect(page.locator('#hyt-readonly-bar')).toHaveCount(0);
  await expect(page.locator('#hyt-api-gate')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).HYT_READ_ONLY)).toBeFalsy();

  // Save one course.
  await page.goto('/pages/courses.html');
  const save = page.locator('#courses-results-grid .hyt-fav-toggle').first();
  await expect(save).toBeVisible();
  await save.click();
  await expect(save).toHaveClass(/active/);

  // Save one internship.
  await page.goto('/pages/internships.html');
  await page.waitForFunction(() => (window as any).HYT_CATALOG
    && (window as any).HYT_CATALOG.getAllOpportunities().length > 0);
  const oppId = await page.evaluate(() => (window as any).HYT_CATALOG.getAllOpportunities()[0].id);
  const oppTitle = await page.evaluate((id) => {
    const row = (window as any).HYT_CATALOG.getAllOpportunities().find((o: any) => o.id === id);
    return row ? (row.titleEn || row.title) : '';
  }, oppId);
  const savedInternship = await page.evaluate((id) => (window as any).HYT_CATALOG.toggleFavorite('internship', id), oppId);
  expect(savedInternship, 'the internship is saved, not refused').toBe(true);

  // Apply to it, in the page's own dialog, with a cover note.
  await page.evaluate((id) => (window as any).openOpportunityApply(id), oppId);
  await expect(page.locator('#apply-step-form')).toBeVisible();
  await expect(page.locator('#apply-step-off')).toBeHidden();
  await page.locator('#apply-cover-note').fill('I would like to join the programme.');
  await page.locator('#confirm-apply-btn').click();
  await expect(page.locator('#apply-step-success')).toBeVisible();
  await expect(page.locator('#apply-success-title')).toHaveText('Application saved in this browser');
  await expect(page.locator('#apply-success-copy')).toContainText('not sent to the employer');
  await page.locator('#apply-step-success button').click();

  // The dashboard, after a reload: both saves and the application, with the real titles.
  await page.goto('/pages/student.html');
  await expect(page.locator('h1').first()).toContainText('Amina Demo');
  /* The KPI band that carried #kpi-saved-count and #kpi-applied-count was retired, and the figures
     moved into #sf-figures, the row student-frame.js draws: Saved is #sf-figure-total-saved there.
     Applications has no figure of its own any more - it is the section below, so its count is the
     rows that list drew. Both facts are asserted where they now live, and toHaveText retries until
     the figure the page means is on screen rather than matching the first frame. */
  await expect(page.locator('#sf-figure-total-saved')).toHaveText('2');
  await expect(page.locator('#student-applications-list .hyt-milestone-item')).toHaveCount(1);
  /* The Saved page draws its cards in labelled groups now, so the grid holds groups rather than
     one card per child. What the test is for is that both saves are on the page, so it counts the
     cards themselves, whichever group holds them. */
  await expect(page.locator('[data-ws-section="saved"] [data-saved-type]')).toHaveCount(2);
  await expect(page.locator('#student-applications-list')).toContainText(oppTitle);
  await expect(page.locator('#student-applications-list')).toContainText('Submitted');

  // Sign out: the session ends. A browser that has had an account and signed out is not a
  // first-time visitor, so it gets the signed-out card - one card, the two ways back in, and no
  // workspace drawn behind it - rather than the shipped preview with another person's rows in it.
  await page.evaluate(() => (window as any).HYT_API.logout());
  expect(await page.evaluate(() => localStorage.getItem('hyt_token'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('hyt_session_user'))).toBeNull();
  await page.goto('/pages/student.html');
  const card = page.locator('#hyt-signed-out');
  await expect(card).toBeVisible();
  await expect(card.locator('h1')).toHaveText('You are signed out of the student dashboard');
  await expect(card.locator('a.hyt-so-in')).toBeVisible();
  // The preview bar is not what this browser gets any more, and the account's own rows are not
  // drawn at all while the card is up.
  await expect(page.locator('#hyt-readonly-bar')).toHaveCount(0);

  expect(calls, 'no API call may leave the browser on the static host').toEqual([]);
});

test('the notice says this is a demo session and keeps the way to the real thing', async ({ page }) => {
  await page.goto('/pages/courses.html');
  const notice = page.locator('#hyt-api-notice');
  await expect(notice).toBeVisible();
  await expect(notice.locator('.hyt-api-notice-text')).toHaveText(DEMO_LINE);
  await expect(notice.locator('.hyt-api-notice-text')).not.toHaveText(STATIC_LINE);
  await expect(notice.locator('.hyt-api-notice-details')).not.toHaveAttribute('open', '');

  // One line, at both widths the projects run at.
  const height = await notice.evaluate((el) => el.getBoundingClientRect().height);
  expect(height).toBeLessThanOrEqual(36);

  /* The whole explanation is the home page's, and only the home page's: the decision is written in
     api-required.js with its reason - the home page is where a visitor lands and the only place that
     needs the whole paragraph, every other page keeps the one line above it. So this page is
     asserted to carry the line and no paragraph, and the paragraph is asserted where it lives. */
  await notice.locator('summary').click();
  await expect(notice.locator('.hyt-api-notice-full-text')).toHaveText('');

  // The catalogue is still the catalogue.
  await expect(page.locator('#courses-results-grid .hyt-card-title').first()).toBeVisible();

  // The home page is where the explanation is, and it keeps the way to the real backend.
  await page.goto('/index.html');
  const homeNotice = page.locator('#hyt-api-notice');
  await expect(homeNotice).toBeVisible();
  await expect(homeNotice.locator('.hyt-api-notice-text')).toHaveText(DEMO_LINE);
  await homeNotice.locator('summary').click();
  const detail = homeNotice.locator('.hyt-api-notice-full-text');
  await expect(detail).toBeVisible();
  /* The demo's own paragraph: what is kept, where it is kept, and what clearing it does. The route
     to the real backend is the no-session state's detail, asserted in the storage-blocked guard. */
  await expect(detail).toContainText('your sign-in, your saves and your applications stay in this browser');
  await expect(detail).toContainText('clearing its site data clears them');
  await expect(detail).toContainText('the real catalogue');
});

test('the demo keeps one namespaced key that survives a reload and a second tab, with no plain password', async ({ page, context }) => {
  await page.goto('/pages/auth.html?redirect=student');
  await page.locator('#btn-signup').click();
  await page.locator('#signup-name').fill('Bassel Demo');
  await page.locator('#signup-email').fill('bassel.demo@example.com');
  await page.locator('#signup-password').fill('HuntYourTrack2026!');
  await page.locator('#signup-password-confirm').fill('HuntYourTrack2026!');
  await page.locator('#signup-submit-btn').click();
  await page.waitForURL(/\/pages\/student\.html/, { timeout: 15000 });

  const stored = await page.evaluate((key) => {
    const raw = localStorage.getItem(key) || '';
    return {
      keys: Object.keys(localStorage),
      document: raw,
      theme: localStorage.getItem('hyt_theme'),
      demo: raw ? JSON.parse(raw) : null
    };
  }, DEMO_KEY);

  // One key of its own, and the keys the site already had are untouched.
  expect(stored.keys).toContain(DEMO_KEY);
  expect(stored.demo && stored.demo.version).toBe(1);
  expect(stored.demo.users.length).toBe(1);
  expect(stored.document).not.toContain('HuntYourTrack2026!');
  expect(stored.document).not.toContain('"password"');

  // A reload keeps the session.
  await page.reload();
  await expect(page.locator('h1').first()).toContainText('Bassel Demo');

  // A second tab in the same browser is the same account.
  const second = await context.newPage();
  await second.goto('/pages/student.html');
  await expect(second.locator('h1').first()).toContainText('Bassel Demo');
  await second.close();

  // A wrong password is refused, by this browser, with the server's own sentence.
  await page.evaluate(() => (window as any).HYT_API.logout());
  await page.goto('/pages/auth.html');
  await page.locator('#login-email').fill('bassel.demo@example.com');
  await page.locator('#login-password').fill('WrongPassword1');
  await page.locator('#login-submit-btn').click();
  /* The card's own sentence for a refusal - "Email or password is not correct." from
     frontend/js/auth.js's signInFailureLine - and the demo adapter says the same words now. This
     guard pinned the older wording, which no surface prints any more; the product's copy is the
     decision, so the spec follows it. */
  await expect(page.locator('#auth-status')).toHaveText('Email or password is not correct.');

  // And the right one signs the same account back in.
  await page.locator('#login-password').fill('HuntYourTrack2026!');
  await page.locator('#login-submit-btn').click();
  await page.waitForURL(/\/pages\/student\.html/, { timeout: 15000 });
  await expect(page.locator('h1').first()).toContainText('Bassel Demo');
});

test('a half-written document starts clean instead of throwing', async ({ page }) => {
  await page.goto('/pages/auth.html?redirect=student');
  await page.evaluate((key) => localStorage.setItem(key, '{"version":1,"users":[{"email"'), DEMO_KEY);
  await page.reload();

  // The page still works, and the adapter is still the one answering.
  expect(await page.evaluate(() => (window as any).HYT_LOCAL_API.active())).toBe(true);
  await page.locator('#btn-signup').click();
  await page.locator('#signup-name').fill('Clean Start');
  await page.locator('#signup-email').fill('clean.start@example.com');
  await page.locator('#signup-password').fill('HuntYourTrack2026!');
  await page.locator('#signup-password-confirm').fill('HuntYourTrack2026!');
  await page.locator('#signup-submit-btn').click();
  await page.waitForURL(/\/pages\/student\.html/, { timeout: 15000 });
  await expect(page.locator('h1').first()).toContainText('Clean Start');

  const doc = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), DEMO_KEY);
  expect(doc.users.length).toBe(1);
  expect(doc.sessions.length).toBe(1);
});

test('a page with a server behind it never reaches the adapter: the call goes over the network', async ({ page }) => {
  const network: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/')) network.push(request.method() + ' ' + request.url());
  });

  await page.goto(`/pages/auth.html?api=${LITE}`);
  expect(await page.evaluate(() => (window as any).HYT_API_CONFIG.useServer)).toBe(true);
  expect(await page.evaluate(() => (window as any).HYT_LOCAL_API.active())).toBe(false);

  // A refused sign-in is the server answering, which is the proof the request left the page.
  await page.locator('#login-email').fill('nobody@example.com');
  await page.locator('#login-password').fill('Whatever123!');
  await page.locator('#login-submit-btn').click();
  /* The card's own sentence for a refusal - "Email or password is not correct." from
     frontend/js/auth.js's signInFailureLine - and the demo adapter says the same words now. This
     guard pinned the older wording, which no surface prints any more; the product's copy is the
     decision, so the spec follows it. */
  await expect(page.locator('#auth-status')).toHaveText('Email or password is not correct.');
  expect(network.some((call) => call.includes('/auth/login')), 'the login went to the API').toBe(true);
  expect(await page.evaluate(() => localStorage.getItem('hyt_demo_v1'))).toBeNull();
});

test('with storage blocked there is no session to keep, and the old contract still holds', async ({ page, context }) => {
  await context.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        return {
          getItem: () => null,
          setItem: () => { throw new DOMException('Storage is blocked in this browser.', 'SecurityError'); },
          removeItem: () => {},
          clear: () => {},
          key: () => null,
          length: 0
        };
      }
    });
  });

  await page.goto('/pages/student.html');
  expect(await page.evaluate(() => (window as any).HYT_LOCAL_API.active())).toBe(false);
  expect(await page.evaluate(() => (window as any).HYT_API_CONFIG.useServer)).toBe(false);
  await expect(page.locator('#hyt-readonly-bar')).toHaveText(READ_ONLY_LINE);

  await page.goto('/pages/courses.html');
  await expect(page.locator('#hyt-api-notice .hyt-api-notice-text')).toHaveText(STATIC_LINE);

  /* And nothing mints a session: the same refusal the static build has always given, because a
     browser that cannot keep one must not pretend it did. */
  const refused = await page.evaluate(async () => {
    try {
      await (window as any).HYT_API.login('someone@example.com', 'Whatever123!');
      return 'resolved';
    } catch (error: any) {
      return error && error.code;
    }
  });
  expect(refused).toBe('api-required');
});
