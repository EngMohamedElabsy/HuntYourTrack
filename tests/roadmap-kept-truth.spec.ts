import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';

/* The Saved figure has to tell the truth when the write fails.
 *
 * WHY THIS EXISTS. The figure read "On your account" whenever the plan had come from the account
 * or been given a name, and never looked at whether the write had landed. So a student whose write
 * was refused saw a box on the canvas, "On your account" above it, and a plan that was in one
 * browser only. This spec forces every roadmap write to answer 500 and then holds the figure to the
 * one fact that matters: it must not say the plan is on the account. */

const SITE = process.env.ROADMAP_KEPT_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';

/* THE CLAIM MOVED, THE CLAIM DID NOT GO. This read the "Saved" figure - [data-figure="kept"], a
 * .hyt-kpi-value and a .hyt-kpi-caption - until the four-figure strip was removed from the page on
 * 27 December at the owner's request. The figure is gone; the thing it was telling the truth about
 * is not. The status region carries it now: #hyt-save-state has a data-state of server, pending,
 * local or none, and a title that says where the plan is and what that means. So the two facts this
 * spec has always held the page to are read from there - it must not say the plan is on the account,
 * and it must say where the plan actually is - and the figure is not restored to keep a test alive. */
const kept = (page: any) => page.evaluate(() => {
  const el = document.getElementById('hyt-save-state') as HTMLElement | null;
  if (!el) return null;
  return {
    state: el.getAttribute('data-state') || '',
    label: (el.textContent || '').trim(),
    title: el.getAttribute('title') || '',
    boxes: (window as any).HYT_ROADMAP.state.ids.length,
    projectId: (window as any).HYT_ROADMAP.state.projectId || '',
  };
});

test.setTimeout(90_000);

test('the Saved figure does not claim the account when the write is refused', async ({ page }) => {
  const email = 'kept.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Kept Student', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);

  let refused = 0;
  await page.route('**/api/v1/roadmap**', (route: any) => {
    const m = route.request().method();
    if (m === 'PUT' || m === 'POST') { refused += 1; return route.fulfill({ status: 500, contentType: 'application/json', body: '{"success":false,"error":"test: the account refused the write"}' }); }
    return route.continue();
  });

  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await page.getByRole('button', { name: 'Add your first box' }).click({ timeout: 25000 });
  await page.waitForTimeout(400);
  if (await page.locator('#hyt-own-label').count()) {
    await page.locator('#hyt-own-label').fill('A box');
    await page.locator('#hyt-own-add').click();
  }
  await page.waitForTimeout(3000);

  const k = await kept(page);
  console.log('KEPT ' + JSON.stringify({ kept: k, refused }));
  expect(refused, 'a write was attempted and refused').toBeGreaterThan(0);
  expect(k!.boxes, 'the box is on the canvas').toBe(1);
  expect(k!.projectId, 'no project on the account').toBe('');
  expect(k!.state, 'the status region does not claim the plan is on the account').not.toBe('server');
  expect(k!.title, 'and says where the plan is').toMatch(/this browser/i);
  await page.screenshot({ path: shot('kept-truth-failed-write.png') });
});
