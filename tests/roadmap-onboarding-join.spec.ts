import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';

/* The join between the questions and the page: onboarding writes the plan as a project, and the
 * roadmap page has to open that project rather than stand beside it.
 *
 * It did not. The page opened the track's own plan - the one with no project id - and its first
 * save wrote a second copy of the same plan, so a student who had just finished onboarding found
 * his Projects list holding the same fifteen boxes twice, under two names. He reported the roadmap
 * broken after onboarding at 07:16; what was actually broken was this join. */

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';

test.setTimeout(180_000);

test('the plan the questions wrote is the plan the page opens, and there is only one of it', async ({ page }) => {
  const email = 'join.' + Date.now() + Math.round(Math.random() * 999) + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Join', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  const token = (await reg.json()).token as string;
  const account = async () => {
    const r = await (await fetch(API + '/roadmaps', { headers: { Authorization: 'Bearer ' + token } })).json();
    return ((r && r.roadmaps) || []) as any[];
  };

  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/onboarding.html');
  await expect(page.locator('.ob-q').first()).toBeVisible({ timeout: 30000 });
  /* a pointer through the questions, the way a person goes through them */
  for (let i = 0; i < 24; i++) {
    if (await page.locator('.ob-card-plan').count()) break;
    const fwd = page.locator('.ob-foot .btn-primary').first();
    const skip = page.locator('.ob-skip').first();
    if (!(await fwd.count()) || !(await fwd.isEnabled())) {
      const answer = page.locator('.ob-choice, .ob-years button, .ob-fields input[type="text"], .ob-fields input:not([type])').first();
      if (await answer.count()) await answer.click();
    }
    if (await fwd.isEnabled()) await fwd.click();
    else if (await skip.count()) await skip.click();
    else break;
    await page.waitForTimeout(500);
  }
  await expect(page.locator('.ob-card-plan')).toHaveCount(1, { timeout: 30000 });
  await expect.poll(async () => (await account()).length, { timeout: 30000 }).toBe(1);
  const written = (await account())[0];
  expect(written.boxes, 'the questions wrote a plan with boxes on it').toBeGreaterThan(5);

  /* the way a person leaves that page: the offer's own control */
  const offer = page.locator('.ob-offer a, .ob-offer button').first();
  if (await offer.count()) await offer.click();
  else await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.locator('#hyt-graph .hyt-cnode').first()).toBeVisible({ timeout: 40000 });

  /* the plan is on the page, and the page is inside the project the questions wrote */
  const shown = await page.evaluate(() => {
    const R = (window as any).HYT_ROADMAP;
    return {
      cards: document.querySelectorAll('#hyt-graph .hyt-cnode').length,
      projectId: R && R.projectId ? String(R.projectId()) : '',
      ids: R && R.state ? R.state.ids.length : -1,
    };
  });
  expect(shown.cards, 'the plan is drawn on the page').toBeGreaterThan(5);
  expect(shown.projectId, 'the page opened the project the questions wrote').toBe(String(written.projectId));
  expect(shown.cards).toBe(Number(written.boxes));

  /* and there is still only one of it: the page did not write a second copy */
  await page.waitForTimeout(2500);
  const after = await account();
  expect(after.length, 'one plan, not two: ' + JSON.stringify(after.map((r) => [r.projectId, r.name]))).toBe(1);
  expect(String(after[0].projectId)).toBe(String(written.projectId));
});
