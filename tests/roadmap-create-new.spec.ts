import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';
import { announceOrigin } from './support/origin';

/* Item 3 of his list: "Create new without choosing a track: today it shows the track itself, or a
 * list, or the layers. It should not put anything on the canvas that he did not ask for."
 *
 * Two halves, both pressed and read in one session:
 *   A. no track chosen - Create makes the project, and the board stays empty: no track in the
 *      page's own list, no ladder band, no layers, no boxes.
 *   B. a track chosen - Create makes the project on that track, and the board is still empty:
 *      the track is not drawn on it and the ladder is not laid out for him.
 */

/* Unset, these cases run on the lite server, where the write is made in the browser. That is not
   the served app, so the lane is in every case name and every case prints its origin; the app's own
   lane is tests/roadmap-plan-full-stack.spec.ts (npm run test:full). */
const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';
const LANE = process.env.ROADMAP_CREATE_TEST_ORIGIN ? 'app' : 'lite';

test.beforeEach(({}, testInfo) => {
  announceOrigin(testInfo, SITE, LANE === 'lite' ? 'lite' : 'the app named by ROADMAP_CREATE_TEST_ORIGIN');
});

async function freshAccount(label: string) {
  const email = label + '.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Create Student', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  const token = (await reg.json()).token as string;
  return { email, token };
}

const readBoard = (page: any) => page.evaluate(() => {
  const R = (window as any).HYT_ROADMAP;
  const graph = document.getElementById('hyt-graph');
  return {
    track: R.state.track,
    layout: R.state.layout,
    boxes: R.state.ids.length,
    cards: document.querySelectorAll('#hyt-graph .hyt-cnode').length,
    bands: document.querySelectorAll('[class*="hyt-band-"]').length,
    ladder: /steps on my plan|Put all \d+ steps/i.test(graph ? graph.textContent || '' : ''),
    selectValue: (document.getElementById('hyt-rm-track') as HTMLSelectElement).value,
    trackShown: (document.getElementById('hyt-rm-track') as HTMLSelectElement).selectedOptions[0]?.textContent?.trim() || '',
    draft: R.state.draft === true,
    name: typeof R.projectName === 'function' ? R.projectName() : '',
  };
});

test.setTimeout(90_000);

test(`[${LANE}] Create with no track chosen makes the project and leaves the canvas empty`, async ({ page }) => {
  const { email, token } = await freshAccount('notrack');
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });

  expect(await page.locator('#hyt-rm-track').inputValue()).toBe('');

  /* New project lives on the Projects tab now; its link opens this form on the roadmap. */
  await page.evaluate(() => (window as any).HYT_ROADMAP_SURFACE.openProjectForm());
  await expect(page.locator('#hyt-project-form')).toBeVisible({ timeout: 25000 });
  await page.locator('#hyt-project-name').fill('No track project');
  await page.locator('#hyt-project-create').click();

  await expect(page.locator('#hyt-graph')).toBeVisible();
  /* The plan is MADE, not held as a draft: with no track chosen it is written to the account under
     the empty track, which is what "no track yet" means. So the create is proved by the project's own
     id and name - draft is false because nothing is waiting for a track any more, and a spec that
     waited for draft true would be waiting for the wall this change removed. */
  await page.waitForFunction(() => {
    const R = (window as any).HYT_ROADMAP;
    return R && R.state && !!R.state.projectId && R.state.folderName === 'No track project';
  }, null, { timeout: 15000 });

  const board = await readBoard(page);
  console.log('A ' + JSON.stringify(board));
  expect(board.draft).toBe(false);
  expect(board.name).toBe('No track project');
  expect(board.track).toBe('');
  expect(board.selectValue).toBe('');
  expect(board.layout).toBe('canvas');
  expect(board.boxes).toBe(0);
  expect(board.cards).toBe(0);
  expect(board.bands).toBe(0);
  expect(board.ladder).toBe(false);
  await page.screenshot({ path: shot('create-no-track.png'), fullPage: false });

  const rows = await (await fetch(API + '/roadmaps', { headers: { Authorization: 'Bearer ' + token } })).json();
  console.log('A rows ' + JSON.stringify((rows.roadmaps || []).map((r: any) => [r.name, r.track])));
});

test(`[${LANE}] Create with a track chosen opens on the layers where the ladder is offered, and seeds nothing`, async ({ page }) => {
  const { email, token } = await freshAccount('withtrack');
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });

  const select = page.locator('#hyt-rm-track');
  const options = await select.locator('option').evaluateAll((els) =>
    els.map((e) => ({ value: (e as HTMLOptionElement).value, label: (e.textContent || '').trim() })).filter((o) => o.value));
  expect(options.length).toBeGreaterThan(0);
  const pick = options[0];
  await select.selectOption(pick.value);

  await page.evaluate(() => (window as any).HYT_ROADMAP_SURFACE.openProjectForm());
  await page.locator('#hyt-project-name').fill('Track project');
  await page.locator('#hyt-project-create').click();

  await page.waitForFunction(() => {
    const R = (window as any).HYT_ROADMAP;
    return R && R.state && R.state.folderName === 'Track project';
  }, null, { timeout: 15000 });
  await page.waitForTimeout(900);

  const board = await readBoard(page);
  console.log('B ' + JSON.stringify(board) + ' pick=' + JSON.stringify(pick));
  expect(board.track).toBe(pick.value);
  /* Layers, not the canvas, and deliberately: the ladder is offered there - the band carries "Put
     all N steps on my plan" - and on the canvas that offer does not come up at all (roadmap-graph.js,
     the track-chosen path: "A plan whose track the person has just chosen opens on the layers,
     because that is where the ladder is offered"). A plan with NO track is the other case and opens
     on the canvas. What this test is really about is unchanged and is the assertion below: the track
     does not put its boxes on the plan. */
  expect(board.layout).toBe('layers');
  expect(board.boxes).toBe(0);
  expect(board.cards).toBe(0);
  /* the band and its offer are expected here - that is what layers is for - so the old assertions
     that there is no band and no offer described the canvas-first design and are gone with it */
  await page.screenshot({ path: shot('create-with-track.png'), fullPage: false });

  const rows = await (await fetch(API + '/roadmaps', { headers: { Authorization: 'Bearer ' + token } })).json();
  console.log('B rows ' + JSON.stringify((rows.roadmaps || []).map((r: any) => [r.name, r.track])));
});
