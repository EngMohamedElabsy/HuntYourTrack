import { test, expect } from '@playwright/test';
import { signIn, DEMO_PASSWORD } from './support/sign-in';
import { announceOrigin } from './support/origin';

/* The full-stack lane for the plan flow: the served app, not the lite adapter.
 *
 * WHY THIS FILE EXISTS. tests/roadmap-create-flow.spec.ts runs against the lite server by default,
 * where the write is made in the browser. On the full stack a student could not create a plan at
 * all - Create sent no request, the page still said it had created one, and the ADD TRACK select
 * never filled though /api/v1/tracks answered with 2,536 tracks - while every plan-flow case was
 * green. A green that cannot tell the app from lite is not evidence about the app.
 *
 * This lane runs the same three assertions a reader's plan depends on, against an origin you name:
 *   - the plan reaches the account;
 *   - a box added to it survives a reload;
 *   - a box survives a sign-out and a sign-in.
 *
 * It FAILS LOUDLY, and never skips, when the origin is missing or does not answer: a lane that
 * quietly does nothing is the failure mode this file was written to end. Run it with
 *   HYT_APP_ORIGIN=http://127.0.0.1:3000 npm run test:full
 * Lite stays the fast default for the rest of the suite.
 */
const APP = (process.env.HYT_APP_ORIGIN || '').replace(/\/+$/, '');
const API = APP + '/api/v1';

test.setTimeout(180_000);
test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  if (!APP) {
    throw new Error('HYT_APP_ORIGIN is not set. This lane tests the served app, and it will not '
      + 'pretend otherwise: set HYT_APP_ORIGIN to the app origin (for example '
      + 'HYT_APP_ORIGIN=http://127.0.0.1:3000) and run npm run test:full.');
  }
  let answered = false;
  try {
    /* Any answer proves a server is there; a 401 means the API is up and wants a token, which is
       the normal case for a route that needs one. What this refuses is silence. */
    const res = await fetch(API + '/tracks');
    answered = res.status > 0;
  } catch (err) {
    answered = false;
  }
  if (!answered) {
    throw new Error(`HYT_APP_ORIGIN=${APP} did not answer ${API}/tracks. Start the app, or point `
      + 'HYT_APP_ORIGIN at the origin that serves it. This lane does not skip: an unreachable app '
      + 'is a red, because a skipped full-stack check looks exactly like a passing one.');
  }
});

async function student(page: any, testInfo: any) {
  announceOrigin(testInfo, APP, 'the served app');
  const email = 'full.' + Date.now() + Math.round(Math.random() * 999) + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'FS', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok, 'the app registers a student').toBe(true);
  const token = (await reg.json()).token as string;
  await signIn(page, email, { origin: APP });
  const account = async () => {
    const r = await (await fetch(API + '/roadmaps', { headers: { Authorization: 'Bearer ' + token } })).json();
    return (r.roadmaps || []) as any[];
  };
  return { email, token, account };
}

test('the plan made by the questions is on the account, on the served app', async ({ page }, testInfo) => {
  const { account } = await student(page, testInfo);
  await page.goto(APP + '/pages/roadmap.html?track=data-science');
  await expect(page.locator('#hyt-rm-q')).toBeVisible({ timeout: 30000 });
  await expect.poll(async () => (await account()).length, { timeout: 60000 }).toBe(1);
  const rows = await account();
  expect(rows[0].track).toBe('data-science');
  expect(rows[0].boxes).toBeGreaterThan(5);
});

test('a course added to the plan is a box, and it survives a reload', async ({ page }, testInfo) => {
  const { account } = await student(page, testInfo);
  await page.goto(APP + '/pages/roadmap.html');
  await expect(page.locator('#hyt-rm-q')).toBeVisible({ timeout: 30000 });
  await page.locator('#hyt-rm-q').click();
  await page.locator('#hyt-rm-q').type('python', { delay: 30 });
  const hits = page.locator('#hyt-rm-results .hyt-rm-hit');
  await expect(hits.first()).toBeVisible({ timeout: 30000 });
  await hits.first().click();
  await expect(page.locator('.hyt-node')).toHaveCount(1, { timeout: 30000 });
  await expect.poll(async () => (await account()).reduce((n, r) => n + (r.boxes || 0), 0), { timeout: 60000 })
    .toBeGreaterThan(0);
  await page.reload();
  await expect(page.locator('.hyt-node')).toHaveCount(1, { timeout: 30000 });
});

test('a box survives a sign-out and a sign-in, on the served app', async ({ page }, testInfo) => {
  const { email, account } = await student(page, testInfo);
  await page.goto(APP + '/pages/roadmap.html');
  await expect(page.locator('#hyt-rm-q')).toBeVisible({ timeout: 30000 });
  await page.locator('#hyt-rm-q').click();
  await page.locator('#hyt-rm-q').type('python', { delay: 30 });
  const hits = page.locator('#hyt-rm-results .hyt-rm-hit');
  await expect(hits.first()).toBeVisible({ timeout: 30000 });
  await hits.first().click();
  await expect(page.locator('.hyt-node')).toHaveCount(1, { timeout: 30000 });
  await expect.poll(async () => (await account()).reduce((n, r) => n + (r.boxes || 0), 0), { timeout: 60000 })
    .toBeGreaterThan(0);
  await page.evaluate(() => { try { window.sessionStorage.clear(); window.localStorage.clear(); } catch (e) { /* private mode */ } });
  await signIn(page, email, { origin: APP });
  await page.goto(APP + '/pages/roadmap.html');
  await expect(page.locator('.hyt-node')).toHaveCount(1, { timeout: 30000 });
});
