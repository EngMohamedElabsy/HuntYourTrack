import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';

/* Item 5 of his list: a way out of the project tab, and a file list.
 *
 * Before this, the projects strip was one button per project and nothing else: no list that holds
 * every project once the row is longer than the strip, and no control that leaves the project you
 * are in. Both are here now - the file list names every project and opens the one picked, and
 * "Leave project" closes the open project without touching its row on the account.
 *
 * Proved with two projects, because a one-item list hides an ordering or id bug. */

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';

test.setTimeout(150_000);

const EMPTY = { ids: [], pos: {}, notes: {}, custom: {}, done: {}, placed: {}, cardText: {}, cards: [], nums: {}, seq: 0, edges: [], view: { x: 0, y: 0, k: 1 } };

test('the file list holds every project, opens the one picked, and a project can be left', async ({ page }) => {
  const email = 'files.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'FL', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  const token = (await reg.json()).token as string;

  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });

  const track = await page.locator('#hyt-rm-track option').evaluateAll((els: Element[]) =>
    (els.map((e) => (e as HTMLOptionElement).value).filter(Boolean))[0]);
  expect(track).toBeTruthy();

  /* two projects on the account, made through the API so the spec tests the list and not the form */
  const made: string[] = [];
  for (const name of ['Alpha plan', 'Beta plan']) {
    const res = await fetch(API + '/roadmap/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ name, track, roadmap: EMPTY }),
    });
    expect(res.ok, 'the project was made').toBe(true);
    made.push(String((await res.json()).project.projectId));
  }

  await page.reload();
  await expect(page.locator('#hyt-project-file option')).toHaveCount(3, { timeout: 25000 });

  /* the file list is the whole shelf, in the order the row draws it, and the first option is the
     one that says no project is open */
  const options = await page.locator('#hyt-project-file option').evaluateAll((els: Element[]) =>
    els.map((e) => ({ v: (e as HTMLOptionElement).value, t: (e.textContent || '').trim() })));
  console.log('OPTIONS ' + JSON.stringify(options));
  expect(options[0].v).toBe('');
  expect(options[0].t).toContain('No project open');
  expect(options.slice(1).map((o) => o.v)).toEqual(made);
  expect(options[1].t).toContain('Alpha plan');
  expect(options[2].t).toContain('Beta plan');

  /* nothing is open, so there is nothing to leave */
  await expect(page.locator('#hyt-project-leave')).toBeHidden();

  /* picking the second project opens the second project - not the first, and not none */
  await page.locator('#hyt-project-file').selectOption(made[1]);
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 20000 }).toBe(made[1]);
  await expect(page.locator('#hyt-project-file')).toHaveValue(made[1]);
  await expect(page.locator('#hyt-project-leave')).toBeVisible();
  await page.screenshot({ path: shot('project-files-1280.png'), fullPage: false });

  /* the way out: the project closes, the row on the account stays, and the list still holds it */
  await page.locator('#hyt-project-leave').click();
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 20000 }).toBe('');
  await expect(page.locator('#hyt-project-file')).toHaveValue('');
  await expect(page.locator('#hyt-project-leave')).toBeHidden();
  const rows = await (await fetch(API + '/roadmaps', { headers: { Authorization: 'Bearer ' + token } })).json();
  const ids = (rows.roadmaps || []).map((r: any) => String(r.projectId));
  console.log('ROWS ' + JSON.stringify(ids));
  expect(ids, 'leaving a project does not delete it').toEqual(expect.arrayContaining(made));
  await expect(page.locator('#hyt-project-file option')).toHaveCount(3);

  /* and the same shelf on a phone */
  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: shot('project-files-375.png'), fullPage: false });
});
