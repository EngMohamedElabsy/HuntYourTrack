import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';
import { announceOrigin } from './support/origin';

/* Item 8 of his list: "drag a saved course in and drop, arrangement organises it".
 *
 * The rail offered only the ladder's steps, so a course the person had already saved could not be
 * brought onto the plan from the page at all. It is a drag source now, with the same payload the
 * canvas's drop handler already takes, and the arrangement organises what lands: in the ordered
 * views the board is laid out again, and on the free canvas a box dropped onto another is moved
 * clear instead of hiding it.
 *
 * Two cases, both pressed and read in one session:
 *   A. two saved courses dragged to the same point both land, and the second is clear of the first
 *   B. a saved course clicked adds its box too - the keyboard road, not only the pointer
 */

const SITE = process.env.ROADMAP_SAVED_DROP_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';
const LANE = process.env.ROADMAP_SAVED_DROP_TEST_ORIGIN ? 'app' : 'lite';

test.beforeEach(({}, testInfo) => {
  announceOrigin(testInfo, SITE, LANE === 'lite' ? 'lite' : 'the app named by ROADMAP_SAVED_DROP_TEST_ORIGIN');
});

async function savedAccount(page: any, label: string) {
  const email = label + '.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Saves Student', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.locator('#hyt-graph')).toBeVisible({ timeout: 25000 });
  await page.waitForFunction(() => (window as any).HYT_CATALOG
    && (window as any).HYT_CATALOG.getAllCourses().length > 0, null, { timeout: 60000 });
  /* the two courses are saved the way a person saves one, through the store the page reads */
  const ids = await page.evaluate(() => {
    const C = (window as any).HYT_CATALOG;
    const picks = C.getAllCourses().slice(0, 2).map((c: any) => String(c.id));
    picks.forEach((id: string) => C.toggleFavorite('course', id));
    return picks;
  });
  expect(ids.length).toBe(2);
  return { ids };
}

const boxes = (page: any) => page.evaluate(() => {
  const R = (window as any).HYT_ROADMAP;
  return { ids: R.state.ids.slice(), pos: R.state.pos };
});

test.setTimeout(90_000);

test(`[${LANE}] two saved courses dragged to the same point both land, and the arrangement keeps them apart`, async ({ page }) => {
  const { ids } = await savedAccount(page, 'saveddrop');
  /* the rail is a panel: it opens from the blocks toggle in the tools bar */
  await page.locator('#hyt-rail-toggle').click();
  const rail = page.locator('.hyt-rail-saves');
  await expect(rail).toBeVisible({ timeout: 20000 });
  await expect(rail.getByText('Your saves')).toBeVisible();
  await expect(page.locator('[data-saved-course]')).toHaveCount(2);
  await page.screenshot({ path: shot('saved-rail.png'), fullPage: false });

  const graph = page.locator('#hyt-graph');
  const vp = page.viewportSize()!;
  const gb = (await graph.boundingBox())!;
  /* Where the drop is aimed. At a desktop width the board is on screen and takes the drop itself;
     at a phone width the board sits under the panels (its top was measured at y=1150 in an 812
     window), so the drop goes to the page and the page maps it into the board's coordinates - the
     same road the page takes for a real finger, which never reaches a board behind the drawer. */
  const boardOnScreen = gb.y < vp.height - 120 && gb.y + 120 > 0;
  const dropTarget = boardOnScreen ? graph : page.locator('body');
  const dropAt = boardOnScreen ? { x: Math.round(gb.width / 2), y: 140 } : { x: Math.round(vp.width / 2), y: Math.round(vp.height / 2) };
  console.log('aim ' + JSON.stringify({ boardOnScreen, dropAt, graphTop: Math.round(gb.y) }));
  for (const id of ids) {
    await page.locator(`[data-saved-course="${id}"]`).dragTo(dropTarget, { targetPosition: dropAt });
    await expect.poll(async () => (await boxes(page)).ids.length, { timeout: 15000 }).toBeGreaterThan(0);
    /* the drawer closes itself once a drop lands on a phone, so it is reopened for the next course */
    if (await page.locator('#hyt-rail').isHidden()) await page.locator('#hyt-rail-toggle').click();
  }

  const state = await boxes(page);
  console.log('landed ' + JSON.stringify(state));
  expect(state.ids.slice().sort()).toEqual(ids.slice().sort());
  const [a, b] = ids;
  const pa = state.pos[a], pb = state.pos[b];
  expect(pa && pb).toBeTruthy();
  const apart = Math.abs(pa.x - pb.x) >= 180 || Math.abs(pa.y - pb.y) >= 110;
  expect(apart, `the second box is clear of the first: ${JSON.stringify([pa, pb])}`).toBe(true);
  /* the frame that proves it: the drawer closed (it closes itself on a drop, and the second course
     reopened it), scrolled to the boxes that landed */
  if (!(await page.locator('#hyt-rail').isHidden())) await page.locator('#hyt-rail-close').click();
  await page.evaluate(() => {
    const el = document.querySelector('#hyt-graph .hyt-cv') as HTMLElement | null;
    if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 100);
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: shot('saved-dropped.png'), fullPage: false });
});

test(`[${LANE}] a saved course clicked on the rail adds its box, without a drag`, async ({ page }) => {
  const { ids } = await savedAccount(page, 'savedclick');
  await page.locator('#hyt-rail-toggle').click();
  await expect(page.locator('[data-saved-course]')).toHaveCount(2, { timeout: 20000 });
  await page.locator(`[data-saved-course="${ids[0]}"]`).click();
  await expect.poll(async () => (await boxes(page)).ids.length, { timeout: 15000 }).toBe(1);
  expect((await boxes(page)).ids).toEqual([ids[0]]);
});
