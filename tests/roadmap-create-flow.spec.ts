import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { addCoursesBySearch } from './support/course-pick';
import { announceOrigin } from './support/origin';

/* The whole way a roadmap comes to exist, driven the way a person does it.
 *
 * His report was that none of it worked: no roadmap could be made, no course added, and nothing
 * during sign-in. The cases here hold the three things that make that true or false - a plan that
 * reaches the account, a box that survives a reload and a sign-out, and a page that says where the
 * plan really is when the write does not land. */

/* WHICH SERVER THESE CASES ARE ABOUT. Unset, they run on the lite server, where the write is made
   in the browser - and that is a different product from the served app. A green here is evidence
   about lite and about nothing else, so the lane is in every case name and every case prints the
   origin it ran against. The served app has its own lane: tests/roadmap-plan-full-stack.spec.ts,
   run with npm run test:full and HYT_APP_ORIGIN set. */
const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';
const LANE = process.env.ROADMAP_CREATE_TEST_ORIGIN ? 'app' : 'lite';

test.beforeEach(({}, testInfo) => {
  announceOrigin(testInfo, SITE, LANE === 'lite' ? 'lite' : 'the app named by ROADMAP_CREATE_TEST_ORIGIN');
});

test.setTimeout(150_000);

async function student(page: any) {
  const email = 'flow.' + Date.now() + Math.round(Math.random() * 999) + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'FL', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  const token = (await reg.json()).token as string;
  await signIn(page, email, { origin: SITE });
  const account = async () => {
    const r = await (await fetch(API + '/roadmaps', { headers: { Authorization: 'Bearer ' + token } })).json();
    return (r.roadmaps || []) as any[];
  };
  return { email, token, account };
}

test(`[${LANE}] the handoff from the questions opens on its ladder, and the plan is on the account`, async ({ page }) => {
  const { account } = await student(page);
  await page.goto(SITE + '/pages/roadmap.html?track=data-science');
  await expect(page.locator('#hyt-rm-q')).toBeVisible({ timeout: 30000 });
  /* the offer on the page before this one says the roadmap opens with its steps, so it does */
  await expect.poll(async () => (await account()).length, { timeout: 30000 }).toBe(1);
  const rows = await account();
  expect(rows[0].track).toBe('data-science');
  expect(rows[0].boxes).toBeGreaterThan(5);
  await expect(page.locator('#hyt-open-docs .hyt-doc')).toHaveCount(1, { timeout: 20000 });
  /* and the page does not also offer to put them on: they are on */
  await expect(page.getByRole('button', { name: /Put all \d+ steps on my plan/ })).toHaveCount(0);
});

test(`[${LANE}] a course added through the search box is a box, and it survives a reload and a sign-out`, async ({ page }) => {
  /* the page's own record of which path asked for an open, so a red here names it */
  await page.addInitScript(() => { (window as any).__HYT_ADOPT_LOG = true; });
  const { email, account } = await student(page);
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.locator('#hyt-rm-q')).toBeVisible({ timeout: 30000 });
  await page.locator('#hyt-rm-q').click();
  /* The search box is the surface this case is about, so the box stays; what changes is that the
     record is named. It used to type 'python' and take the first hit, which made the case a claim
     about the catalogue answering 'python' - a term it stops answering leaves the case red on data
     that got smaller. The ids clicked come back, and the box on the board is checked against them. */
  const added = await addCoursesBySearch(page, 1, {
    afterEach: async () => { await expect(page.locator('.hyt-node')).toHaveCount(1, { timeout: 20000 }); },
  });
  expect(added.length, 'the search box found no course at all - the catalogue offered nothing to add').toBe(1);
  /* A plan with no name and no track is not written - the page asks for the name in its own form
     rather than inventing one, and the plan reaches the account once it has both. */
  await expect(page.locator('#hyt-project-form')).toBeVisible({ timeout: 20000 });
  await page.fill('#hyt-project-name', 'Python path');
  await page.getByRole('button', { name: /^Create$/ }).first().click();
  const sel = page.locator('#hyt-rm-track');
  const tracks = await sel.locator('option').evaluateAll((els: Element[]) =>
    (els as HTMLOptionElement[]).map((o) => o.value).filter(Boolean));
  await sel.selectOption(tracks[0]);
  await expect.poll(async () => (await account()).map((r) => r.name + ':' + r.boxes).join('|'), { timeout: 30000 }).toContain('Python path:1');
  /* ONE ROW PER PLAN. The page writes a plan at load under a default name and the reader then names
     it; a rename that added a row beside that one left two plans with the same name in the
     account - measured once as p2 track "Other" and p3 track "" both called "Python path". The
     reader cannot tell those apart, so the count is part of what this test holds. */
  const rows = await account();
  /* The page keeps a log of every write it made and what each one carried, because "two plans" is a
     symptom and the cause is which write created the second: a write with no projectId on a plan that
     already has a row makes one. Printed here so the next failure says so itself. */
  const writes = await page.evaluate(() => (window as any).HYT_ROADMAP_WRITES || []);
  expect(rows.length, `one plan, not ${rows.length}: ` + JSON.stringify(rows.map((r) => r.name))
    + ' | writes: ' + JSON.stringify(writes.map((w: any) => (w.projectId ? 'id' : 'no-id') + ' ' + w.name + ' (' + w.boxes + ' boxes)'))
    + ' | opens: ' + JSON.stringify(await page.evaluate(() => (window as any).HYT_ROADMAP.openLog()))).toBe(1);
  expect(rows[0].name).toBe('Python path');
  await page.reload();
  await expect(page.locator('.hyt-node')).toHaveCount(1, { timeout: 30000 });
  await page.evaluate(() => { try { window.sessionStorage.clear(); window.localStorage.clear(); } catch (e) { /* private mode */ } });
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.locator('.hyt-node')).toHaveCount(1, { timeout: 30000 });
});

test(`[${LANE}] a write that does not land says so instead of claiming the account`, async ({ page }) => {
  await student(page);
  await page.goto(SITE + '/pages/roadmap.html');
  const sel = page.locator('#hyt-rm-track');
  await expect(sel).toBeEnabled({ timeout: 30000 });
  /* THE TRACK IS READ INSIDE THE POLL THAT WAITS FOR IT. Reading the list once after a separate
     poll left a window: the menu is rebuilt when the catalogue lands, and a read that arrived
     between the poll and the press took options[0] of a list that had been replaced - measured as
     "selectOption: options[0]: expected object, got undefined". The poll now answers with the value
     itself, so the value it returns is a value it just saw. */
  const withLadderValue = await expect.poll(async () => sel.locator('option').evaluateAll((els: Element[]) => {
    const values = (els as HTMLOptionElement[]).map((o) => o.value).filter(Boolean);
    return values.indexOf('agriculture') >= 0 ? 'agriculture' : (values.filter((v) => v !== 'Other')[0] || '');
  }), { timeout: 30000, message: 'no track with a ladder in the menu' }).not.toBe('').then(() => sel.locator('option').evaluateAll((els: Element[]) => {
    const values = (els as HTMLOptionElement[]).map((o) => o.value).filter(Boolean);
    return values.indexOf('agriculture') >= 0 ? 'agriculture' : (values.filter((v) => v !== 'Other')[0] || '');
  }));
  const tracks: string[] = [withLadderValue];
  /* A TRACK WITH A LADDER, NOT THE FIRST OPTION. The first option in this menu is "Other", which
     has no ladder: measured on a fresh account, choosing it sets the track and draws nothing - no
     form, no plan, no boxes - so the form this test waits for never opens and the failure is about
     the menu rather than about the write it is here to hold. */
  const withLadder = tracks.indexOf('agriculture') >= 0 ? 'agriculture' : tracks.filter((t) => t !== 'Other')[0];
  await sel.selectOption(withLadder);
  await expect(page.locator('#hyt-project-form')).toBeVisible({ timeout: 20000 });
  await page.fill('#hyt-project-name', 'Named plan');
  await page.getByRole('button', { name: /^Create$/ }).first().click();
  await page.waitForTimeout(1200);
  /* now every write fails */
  await page.route('**/api/v1/roadmap', (route) => {
    if (route.request().method() === 'PUT') return route.fulfill({ status: 500, body: 'nope' });
    return route.continue();
  });
  await page.locator('#hyt-rm-q').click();
  await page.locator('#hyt-rm-q').type('python', { delay: 30 });
  const hits = page.locator('#hyt-rm-results .hyt-rm-hit');
  await expect(hits.first()).toBeVisible({ timeout: 20000 });
  await hits.first().click();
  await expect.poll(async () => page.evaluate(() => Array.from(document.querySelectorAll('[role="status"]'))
    .map((n) => (n.textContent || '')).join(' ')), { timeout: 20000 }).toContain('did not reach your account');
  const kept = await page.evaluate(() => Array.from(document.querySelectorAll('[role="status"]'))
    .map((n) => (n.textContent || '')).join(' '));
  /* Where the sentence lives, and why it moved. The page used to say "This browser only" in three
     places - this status region, the rail's saved label, and a figures tile - and the owner asked
     for the repetition to go, so the four figures left the page. The sentence did not disappear
     with them: a write that does not land still has to say so where a person is looking when it
     fails, which is the status region this test already polls. The assertion is the claim, not the
     tile: after a failed write the page says the plan is in this browser only instead of implying
     the account has it. */
  /* The status region's own sentence, which is where the claim lives now: a forced 500 leaves it
     reading "Saved  That did not reach your account. The plan is saved in this browser." The tile
     this line used to read said "This browser only"; the tile is gone and the sentence is not, so
     the assertion follows the words to the surface that carries them. */
  expect(kept).toContain('saved in this browser');
});

test(`[${LANE}] the page does not explain itself above the band`, async ({ page }) => {
  await student(page);
  await page.goto(SITE + '/pages/roadmap.html?track=software-engineering');
  await expect(page.locator('#hyt-rm-q')).toBeVisible({ timeout: 30000 });
  const text = await page.evaluate(() => document.body.innerText);
  expect(text).not.toContain('None of it is on your plan yet');
  expect(text).not.toContain('Back to the page, at the same place');
});

test(`[${LANE}] the questions end with the plan on the account, before anything is pressed on the offer`, async ({ page }) => {
  const { account } = await student(page);
  await page.goto(SITE + '/pages/onboarding.html');
  await expect(page.locator('.ob-q').first()).toBeVisible({ timeout: 30000 });
  /* A pointer through the questions, the way a person goes through them: take the first answer,
     press the button the card offers, and where the card lets you leave a question out, leave it. */
  for (let i = 0; i < 22; i++) {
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
    await page.waitForTimeout(600);
  }
  await expect(page.locator('.ob-card-plan')).toHaveCount(1, { timeout: 30000 });
  /* the row exists because the questions ended, not because the offer was pressed */
  await expect.poll(async () => (await account()).length, { timeout: 30000 }).toBe(1);
  const rows = await account();
  expect(rows[0].track).toBeTruthy();
  expect(rows[0].boxes).toBeGreaterThan(5);
  await expect(page.locator('.ob-offer')).toHaveCount(1);
});
