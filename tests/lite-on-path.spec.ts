import { test, expect, Page } from '@playwright/test';
import { LITE_ORIGIN, registerStudent, signIn as signInShared } from './support/sign-in';
import { randomUUID } from 'node:crypto';

/* The on-path: the same site served by the backend, in lite mode, with the API turned on
 * the way docs/run-locally.md says to turn it on (?api=). This is the half that proves
 * the gating did not break the real flow: a real sign-in, a real save on the account,
 * and the role guard still doing its job. */

const LITE = LITE_ORIGIN;
const DEMO_PASSWORD = 'HuntYourTrack2026!';

/* The switch api-config.js reads: a stored hytApiBase turns the API on for every page in
 * this browser, which is what ?api= leaves behind on the first visit. Setting it before
 * the page's own scripts run is the same state a visitor who used ?api= is in. */
/* WHAT THE PRIMING LINE IS FOR, AND WHAT IT COSTS ON MOBILE.
 *
 * The beforeEach above is the bare first visit the original file made: it sets the storage
 * key before the page's own scripts run, which is the state a visitor who used ?api= is in.
 * Folding it away was measured and rejected - three folded runs on mobile came back fail,
 * pass, fail at 1.3 and 1.4 minutes against three unfolded runs at 52.5, 53.9 and 54.3
 * seconds all 8/8 - so this one line stays and everything else is folded onto the shared
 * helpers.
 *
 * The third mobile run owed on that decision was taken on 23 December 2026 on the landed
 * tree: 7 passed, 1 failed, the failure being "a course report reaches the server queue and
 * says so" waiting for #details-report-btn. The same full file was then run on the commit
 * before the fold (fe60596e0) on the same machine and failed the same single case, 7 passed
 * 1 failed - so that failure is the file's own ordering, not this line, and this line is
 * cleared by the comparison rather than by the count. The failing case passes in isolation
 * on both trees (17.7s with the fold, 18.5s without).
 */
test.beforeEach(async ({ page }) => {
  await page.addInitScript((base: string) => {
    try { window.localStorage.setItem('hytApiBase', base); } catch (e) { /* storage blocked */ }
  }, LITE);
});

function withApi(path: string): string {
  return `${LITE}${path}?api=${LITE}`;
}

async function signIn(page: Page, email: string) {
  await signInShared(page, email);
}

async function sessionToken(page: Page): Promise<string> {
  return page.evaluate(() => sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token') || '');
}

test('the ?api= form turns the API on for the page it is on', async ({ page }) => {
  await page.goto(`${LITE}/pages/courses.html?api=${LITE}`);
  expect(await page.evaluate(() => (window as any).HYT_API_CONFIG.useServer)).toBe(true);
  await expect(page.locator('#hyt-api-notice')).toHaveCount(0);
  await expect(page.locator('#courses-results-grid .hyt-card-title').first()).toBeVisible();
});

test('a student signs in and the dashboard is the dashboard', async ({ page }) => {
  await signIn(page, 'student@huntyourtrack.local');
  await page.waitForURL(/student\.html/);

  await expect(page.locator('#hyt-api-gate')).toHaveCount(0);
  await expect(page.locator('#hyt-api-notice')).toHaveCount(0);
  await expect(page.locator('#student-welcome-heading')).toContainText('Welcome back');

  // A session the server issued: three JWT parts, and /auth/me answers for it.
  const token = await sessionToken(page);
  expect(token.split('.')).toHaveLength(3);
  const email = await page.evaluate(async () => {
    const base = (window as any).HYT_API_CONFIG.baseUrl;
    const token = sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token');
    const res = await fetch(base + '/auth/me', { headers: { Authorization: 'Bearer ' + token } });
    return (await res.json()).user.email;
  });
  expect(email).toBe('student@huntyourtrack.local');
});

/* Its own account, not the demo student.
 *
 * Two projects run at once on a shard (mobile and desktop), so this test had a twin pressing the
 * same course's button on the same demo account at the same moment. One press saved and the other
 * unsaved, and whichever ran first polled a count the other had just changed: "expected 2, received
 * 0", three times, on three different trees. The save route was never at fault - the test was
 * sharing a write with itself. A fresh account per run makes the count this test's own. */
async function freshStudent(page: Page): Promise<void> {
  /* VARIANT A: shared helpers, with the bare first visit the original made. */
  await page.goto(`${LITE}/pages/auth.html`);
  const made = await registerStudent(page.request, {
    name: 'On Path Student',
    email: `lite-on-path-${randomUUID()}@example.com`,
    password: DEMO_PASSWORD,
  });
  if (made.status !== 201) throw new Error(`register failed: ${made.status}`);
  await signInShared(page, made.email, { password: DEMO_PASSWORD, landing: /student\.html/ });
}

test('saving a course is recorded on the account', async ({ page }) => {
  await freshStudent(page);
  await page.goto(`${LITE}/pages/courses.html`);

  const save = page.locator('#courses-results-grid .hyt-fav-toggle').first();
  await expect(save).toBeVisible();
  const id = await save.getAttribute('data-fav-id');
  expect(id).toBeTruthy();
  const wasSaved = (await save.getAttribute('class') || '').includes('active');

  const serverSaves = async () => page.evaluate(async () => {
    const base = (window as any).HYT_API_CONFIG.baseUrl;
    const token = sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token');
    const res = await fetch(base + '/saves', { headers: { Authorization: 'Bearer ' + token } });
    const body = await res.json();
    return (body.saved || []).map((row: any) => String(row.course_external || row.internship_external || row.job_external || row.id));
  });

  /* What the server actually answered, kept so a failure says which shape it is: a 200 with an
     empty array (the rows went somewhere else), a 401 (the session is gone), or a write that never
     left. The count alone cannot tell those apart, and this test failed three times on the count. */
  const trail: string[] = [];
  page.on('response', async (res) => {
    const url = res.url();
    if (!/\/api\/v1\/saves/.test(url)) return;
    let body = '';
    try { body = (await res.text()).slice(0, 200); } catch (e) { body = '<unreadable>'; }
    trail.push(`${res.request().method()} ${url.replace(LITE, '')} -> ${res.status()} ${body}`);
  });
  const tokenBefore = (await sessionToken(page)) || '';
  const before = (await serverSaves()).length;
  await save.click();
  await expect(page.locator('#hyt-api-say')).toHaveCount(0);
  // The click handler awaits the server, but Playwright's click does not await that promise.
  // Poll the persisted state instead of sampling the API while the write may still be in flight.
  try {
    await expect.poll(async () => (await serverSaves()).length, { timeout: 10000 })
      .toBe(wasSaved ? before - 1 : before + 1);
  } catch (err) {
    const tokenAfter = (await sessionToken(page)) || '';
    console.log('[saves evidence] before=%d wasSaved=%s tokenBefore=%d chars tokenAfter=%d chars same=%s',
      before, wasSaved, tokenBefore.length, tokenAfter.length, tokenBefore === tokenAfter);
    console.log('[saves evidence] requests: %s', JSON.stringify(trail));
    console.log('[saves evidence] final read: %s', JSON.stringify(await serverSaves()));
    throw err;
  }
});

test('a student session is told the console belongs to another account type, and keeps its session', async ({ page }) => {
  await signIn(page, 'student@huntyourtrack.local');
  await page.waitForURL(/student\.html/);

  const answer = await page.goto(`${LITE}/pages/admin.html`);
  /* No bounce to auth.html, and no sign-in form: the console is not this account's document, so the
     server refuses it with 403 and the same card the guard used to draw after the markup had
     already arrived - which account type the page is for, which one this is, and one press to the
     workspace the student actually has. A sign-in form here read as being logged out, which is the
     defect #2149 removed; serving the console first was the defect the server gate removes. */
  expect(answer?.status()).toBe(403);
  await expect(page.locator('#hyt-wrong-workspace')).toBeVisible();
  await expect(page).toHaveURL(/\/pages\/admin\.html/);
  await expect(page.locator('#hyt-wrong-workspace h1')).toContainText('signed in as a student');
  await expect(page.locator('#hyt-wrong-workspace a.hyt-so-in')).toHaveAttribute('href', '/pages/student.html');
  await expect(page.locator('#hyt-api-gate')).toHaveCount(0);
});

test('an admin session opens the console', async ({ page }) => {
  await signIn(page, 'youssef.kamal@example.com');
  await page.waitForURL(/admin\.html/);

  await expect(page).not.toHaveURL(/auth\.html/);
  await expect(page.locator('#hyt-api-gate')).toHaveCount(0);
  await expect(page.locator('#hyt-api-notice')).toHaveCount(0);
});

/* The apply modal has two states and they must never mix: a success the server
 * confirmed, and a refusal that says nothing was sent. The failure copy used to be
 * listed in the hand-off next to the success copy, which read as if one state said
 * both things. These two tests pin each state to its own words. */

async function firstOpportunityId(page: Page): Promise<string> {
  for (let attempt = 0; attempt < 24; attempt++) {
    const id = await page.evaluate(() => {
      const manager: any = (window as any).hytOpportunities;
      const list = manager && typeof manager.getAll === 'function' ? (manager.getAll() || []) : [];
      const found = list.find((opp: any) => opp && opp.id);
      return found ? String(found.id) : '';
    });
    if (id) return id;
    await page.waitForTimeout(250);
  }
  return '';
}

/* The catalogue arrives in two waves, and the first one is not the list.
 *
 * Measured on the lite server: immediately after navigation HYT_CATALOG.getAllOpportunities()
 * holds 5 opportunities; two seconds later it holds 311. Those first five are the demo rows the
 * seeded account has already applied to, so a choice made in that first wave is either empty or an
 * application this account already has. The server then answers alreadyApplied, the page correctly
 * keeps the form up and says nothing new (#1220), and the success title keeps the initial markup it
 * was rendered with - which reads as a copy mismatch when it is really a precondition nobody checked.
 */
async function settledCatalogue(page: Page): Promise<void> {
  let previous = -1;
  for (let attempt = 0; attempt < 40; attempt++) {
    const size = await page.evaluate(() => {
      const store = (window as any).HYT_CATALOG;
      return store && typeof store.getAllOpportunities === 'function' ? store.getAllOpportunities().length : 0;
    });
    if (size > 1 && size === previous) return;
    previous = size;
    await page.waitForTimeout(250);
  }
}

/* The first opportunity this account has NOT already applied to.
 *
 * The lite server keeps its applications in .data/lite-state.json, so they survive a run: a second
 * run of this file would open the dialog on a posting this account already applied to, the server
 * would answer alreadyApplied, and the page would (correctly, since #1220) keep the form up and say
 * nothing new was recorded - which is not the path this test is about. Picking an unapplied id is
 * what makes "a catalogue application says it was recorded" true on every run rather than only on a
 * clean machine. */
async function firstUnappliedOpportunityId(page: Page): Promise<string> {
  const applied = await page.evaluate(async () => {
    const base = (window as any).HYT_API_CONFIG.baseUrl;
    const token = sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token');
    const res = await fetch(base + '/applications', { headers: { Authorization: 'Bearer ' + token } });
    const body = await res.json().catch(() => ({}));
    return (body.applications || []).map((row: any) => String(row.target_id || row.targetId || ''));
  });
  return page.evaluate((skip: string[]) => {
    const store = (window as any).HYT_CATALOG;
    const list = (store && typeof store.getAllOpportunities === 'function' ? store.getAllOpportunities() : []) || [];
    /* A CATALOGUE listing, not a posting on this platform. The first opportunity on the page used
     * to be a catalogue listing and this file said so; once another spec in the same run creates a
     * posting, a platform posting can be first, the dialog correctly answers "Application sent",
     * and these two tests fail for a reason that was never about the copy. Naming the kind is what
     * makes the fixture the one the assertions are about, on any store. */
    const found = list.find((opp: any) => opp && opp.id
      && opp.postingOnPlatform !== true
      && skip.indexOf(String(opp.id)) === -1);
    return found ? String(found.id) : '';
  }, applied);
}

async function openApply(page: Page): Promise<string> {
  await page.goto(`${LITE}/pages/internships.html`);
  await settledCatalogue(page);
  let id = await firstUnappliedOpportunityId(page);
  if (!id) id = await firstOpportunityId(page);
  expect(id, 'this fixture has no opportunity left to apply to, so the test cannot exercise a new application').toBeTruthy();
  await page.evaluate((target: string) => (window as any).openOpportunityApply(target), id);
  await expect(page.locator('#apply-step-form')).toBeVisible();
  return id;
}

/* THE EXPECTED WORDS CHANGED, and this is why, because an assertion edited with no reason reads as
 * a test bent to fit the code. The first opportunity on the internships page is a CATALOGUE listing
 * from a provider who has no account here. Applying to it never reached anybody: the request wrote
 * one row and created no notification, thread, message or mail. The dialog answered "Application
 * sent", which named a recipient that does not exist. It now says what happened and names the action
 * that does reach the provider. The posting path still says "Application sent" - a posting here
 * really does reach its employer - and it is covered by the copy test in tests/apply-copy.test.js.
 */
test('a catalogue application says it was recorded, not sent', async ({ page }) => {
  await signIn(page, 'student@huntyourtrack.local');
  await page.waitForURL(/student\.html/);
  const id = await openApply(page);

  await page.click('#confirm-apply-btn');
  /* If the server answers alreadyApplied the page keeps the form up and says nothing new (#1220),
     which is right - and the success title keeps its initial markup, which is not a copy bug. That
     is a precondition this test failed to meet, so it is named here. */
  await expect(page.locator('#apply-step-success'), 'the dialog never reached its success step: the server answered alreadyApplied, so this run reused an application the account already had').toBeVisible({ timeout: 10000 });
  await expect(page.locator('#apply-success-title')).toHaveText('Recorded in your workspace');
  const copy = page.locator('#apply-success-copy');
  await expect(copy).toContainText('not a posting on HuntYourTrack');
  await expect(copy).toContainText('We saved it to your applications so you can track it');
  await expect(copy).toContainText('We do not send it to');
  await expect(copy).toContainText('use their Apply Now link to apply to them');
  await expect(copy).not.toContainText('Application sent');

  const stored = await page.evaluate(async () => {
    const base = (window as any).HYT_API_CONFIG.baseUrl;
    const token = sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token');
    const res = await fetch(base + '/applications', { headers: { Authorization: 'Bearer ' + token } });
    const body = await res.json();
    return (body.applications || []).map((row: any) => String(row.target_id || row.targetId || ''));
  });
  expect(stored).toContain(id);
});

test('an application the server refused says it was not recorded', async ({ page }) => {
  await signIn(page, 'student@huntyourtrack.local');
  await page.waitForURL(/student\.html/);
  await page.route('**/applications', (route) => {
    if (route.request().method() === 'POST') {
      return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ success: false, error: 'storage unavailable' }) });
    }
    return route.continue();
  });
  await openApply(page);

  await page.click('#confirm-apply-btn');
  /* The sentence follows the promise. A catalogue internship is not an employer-owned posting, so
     the page records the application in the student's workspace rather than claiming to send it;
     the refused path now says what it failed to do. */
  await expect(page.locator('#apply-success-title')).toHaveText('The application was not recorded');
  const copy = page.locator('#apply-success-copy');
  await expect(copy).toContainText('The server did not record it');
  await expect(copy).toContainText('storage unavailable');
  await expect(copy).not.toContainText('student workspace');
  await expect(copy).not.toContainText('Application sent');
  await expect(page.locator('#apply-step-success')).not.toContainText('recorded the application');
});

/* The report on a course page is the one place main and this unit met in the same
 * function: main put the session header on the request, this unit removed the local
 * copy and the swallowed failure. This proves the merged version reaches the queue
 * and prints what the server said. */
test('a course report reaches the server queue and says so', async ({ page }) => {
  await signIn(page, 'student@huntyourtrack.local');
  await page.waitForURL(/student\.html/);
  await page.goto(`${LITE}/pages/courses.html`);
  await page.waitForSelector('#courses-results-grid .hyt-fav-toggle', { timeout: 20000 });
  const id = await page.getAttribute('#courses-results-grid .hyt-fav-toggle', 'data-fav-id');

  await page.goto(`${LITE}/pages/details.html?id=${encodeURIComponent(String(id))}&api=${LITE}`);
  await page.waitForTimeout(800);
  await page.click('#details-report-btn');
  await expect(page.locator('#hyt-report-form')).toBeVisible();
  await expect(page.locator('#hyt-report-form button[type=submit]')).toHaveText('Submit Report');

  await page.fill('#hyt-report-msg', 'The link on this card does not open.');
  await page.click('#hyt-report-form button[type=submit]');
  await expect(page.locator('#hyt-report-status')).toHaveText('Report submitted. Follow it in Support Messages, where the admin reply and its status appear.');
  await expect(page.locator('#hyt-report-status')).toHaveCSS('color', 'rgb(16, 185, 129)');
});
