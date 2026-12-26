import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';
import { announceOrigin } from './support/origin';

/* Item 1 of the pen rebuild: the pen is an ink tool.
 *
 * He asked for a pen that draws with the hand, and the sheet had been carrying a Shape row that
 * duplicated the shapes door beside it. So the pen draws freehand strokes now, the Shape row is out
 * of its sheet, and a stroke is a first-class thing in the plan: points in board coordinates, a
 * width and a colour, saved with everything else and back after a reload.
 *
 * Three cases, the three the pen has to survive:
 *   A. draw, read the plan's own record, reload, and the stroke is still there - same points, same
 *      width, same colour, same place
 *   B. a long stroke drawn end to end is still drawn end to end after a reload: the point a cap
 *      would have cut off is the one this asserts
 *   C. pressing the pen arms ink rather than placing a shape, and the sheet it opens has width and
 *      colour and no Shape row
 */

const SITE = process.env.ROADMAP_INK_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';
const LANE = process.env.ROADMAP_INK_TEST_ORIGIN ? 'app' : 'lite';

test.beforeEach(({}, testInfo) => {
  announceOrigin(testInfo, SITE, LANE === 'lite' ? 'lite' : 'the app named by ROADMAP_INK_TEST_ORIGIN');
});

async function freshAccount(label: string) {
  const email = label + '.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Ink Student', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  const token = (await reg.json()).token as string;
  return { email, token };
}

async function board(page: any) {
  await page.setViewportSize({ width: 1280, height: 900 });
  const { email } = await freshAccount('ink');
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.locator('#hyt-graph')).toBeVisible({ timeout: 25000 });
  /* the account's own plan answers after the page has drawn: a stroke drawn before that answer
     would be replaced by the plan the account holds, so the board is given its moment first */
  await page.waitForTimeout(1800);
  /* the pen is armed before the box is measured: an empty plan draws its own panel until a tool
     asks for the board, and arming the pen is that ask */
  await page.locator('#hyt-tool-pen').click();
  await expect(page.locator('#hyt-tool-pen')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(300);
  /* arming the pen asks for the board, and the board is below the panels above it: the drag points
     are measured from a board that is actually in the window, or the press lands outside it */
  await page.locator('#hyt-graph').scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  return (await page.locator('#hyt-graph').boundingBox())!;
}

const readInk = (page: any) => page.evaluate(() => {
  const R = (window as any).HYT_ROADMAP;
  const list = (R && R.state && R.state.strokes) || [];
  const s = list.length ? list[list.length - 1] : null;
  return {
    count: list.length,
    points: s ? s.points.length : 0,
    width: s ? s.width : null,
    stroke: s ? s.stroke : null,
    first: s ? s.points[0] : null,
    last: s ? s.points[s.points.length - 1] : null,
    paths: document.querySelectorAll('#hyt-graph .hyt-ink').length,
  };
});

test.setTimeout(90_000);

test(`[${LANE}] the pen draws ink, and the plan keeps it across a reload`, async ({ page }) => {
  const b = await board(page);
  const x0 = b.x + 180, y0 = b.y + 200;

  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 1; i <= 40; i += 1) {
    await page.mouse.move(x0 + i * 7, y0 + Math.sin(i / 4) * 36);
  }
  await page.mouse.up();
  await expect(page.locator('#hyt-graph .hyt-ink')).toHaveCount(1, { timeout: 10000 });

  const drawn = await readInk(page);
  console.log('drawn ' + JSON.stringify(drawn));
  expect(drawn.count).toBe(1);
  expect(drawn.points).toBeGreaterThan(5);
  expect(drawn.width).toBe(2.5);
  expect(drawn.stroke).toBe('var(--color-foreground)');
  await page.screenshot({ path: shot('ink-drawn.png'), fullPage: false });

  await page.reload();
  await expect(page.locator('#hyt-graph .hyt-ink')).toHaveCount(1, { timeout: 25000 });
  const back = await readInk(page);
  console.log('back ' + JSON.stringify(back));
  expect(back.count).toBe(1);
  expect(back.points).toBe(drawn.points);
  expect(back.width).toBe(drawn.width);
  expect(back.stroke).toBe(drawn.stroke);
  expect(back.first).toEqual(drawn.first);
  expect(back.last).toEqual(drawn.last);
});

test(`[${LANE}] a long stroke is still drawn end to end after a reload`, async ({ page }) => {
  const b = await board(page);
  const x0 = b.x + 60, y0 = b.y + 260;
  const steps = 30;
  const stepX = 30;
  /* the board is drawn at a zoom, so a screen pixel is not a board pixel: the distance the hand
     travelled is measured in the board's own units before it is compared to the saved points */
  const k = await page.evaluate(() => (window as any).HYT_ROADMAP.state.view.k || 1);

  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 1; i <= steps; i += 1) {
    await page.mouse.move(x0 + i * stepX, y0 + (i % 2 ? 4 : -4));
  }
  await page.mouse.up();
  await expect(page.locator('#hyt-graph .hyt-ink')).toHaveCount(1, { timeout: 10000 });

  const drawn = await readInk(page);
  console.log('long ' + JSON.stringify({ points: drawn.points, first: drawn.first, last: drawn.last }));
  expect(drawn.points).toBeGreaterThan(3);

  await page.reload();
  await expect(page.locator('#hyt-graph .hyt-ink')).toHaveCount(1, { timeout: 25000 });
  const back = await readInk(page);
  console.log('long back ' + JSON.stringify({ points: back.points, first: back.first, last: back.last }));

  /* the end of the stroke is where the hand stopped, not where a cap would have cut it: the
     distance the hand travelled across the board is still there, to within a couple of pixels */
  expect(back.last[0] - back.first[0]).toBeGreaterThan((steps * stepX) / k - 12);
  expect(back.points).toBe(drawn.points);
});

test(`[${LANE}] the pen arms ink, and its sheet has width and colour and no Shape row`, async ({ page }) => {
  const b = await board(page);
  const pen = page.locator('#hyt-tool-pen');
  await expect(pen).toHaveClass(/is-on/);
  await expect(page.locator('#hyt-pen-sheet')).toBeHidden();

  await page.locator('#hyt-pen-caret').click();
  const sheet = page.locator('#hyt-pen-sheet');
  await expect(sheet).toBeVisible({ timeout: 10000 });
  /* the Shape row is gone: the shapes door beside the pen is the only way to a shape */
  expect(await sheet.locator('[data-pen-shape]').count()).toBe(0);
  expect(await sheet.locator('[data-pen-size]').count()).toBe(3);
  expect(await sheet.locator('[data-pen-colour]').count()).toBeGreaterThan(2);
  await expect(sheet.locator('[data-pen-action="draw"]')).toHaveText('Draw');

  await sheet.locator('[data-pen-size="l"]').click();
  await sheet.locator('[data-pen-colour]').nth(1).click();
  const chosen = await sheet.locator('[data-pen-colour][aria-pressed="true"]').getAttribute('data-pen-colour');
  await sheet.locator('[data-pen-action="draw"]').click();
  await expect(sheet).toBeHidden();

  const x0 = b.x + 220, y0 = b.y + 320;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 1; i <= 20; i += 1) await page.mouse.move(x0 + i * 6, y0 + i * 2);
  await page.mouse.up();
  await expect(page.locator('#hyt-graph .hyt-ink')).toHaveCount(1, { timeout: 10000 });

  const ink = await readInk(page);
  console.log('sized ' + JSON.stringify({ width: ink.width, stroke: ink.stroke, chosen }));
  expect(ink.width).toBe(4);
  expect(ink.stroke).toBe(chosen);
});

test(`[${LANE}] the plan's fingerprint follows every field the plan carries`, async ({ page }) => {
  await board(page);
  /* The class of bug this ends: a hand-written list of fields in the fingerprint, and a field that
     joins the plan but not the list - the page draws the change, says it saved, and the next load
     has the old value. A field nobody has written yet has to move the fingerprint; the one stamp
     the save writes itself must not. */
  const fp = await page.evaluate(() => {
    const R = (window as any).HYT_ROADMAP;
    const live = R.state;
    return {
      base: R.planFingerprint(live),
      unknown: R.planFingerprint(Object.assign({}, live, { aFieldNobodyHasWrittenYet: { a: 1 } })),
      stamp: R.planFingerprint(Object.assign({}, live, { updatedAt: 123456 })),
      ink: R.planFingerprint(Object.assign({}, live, {
        strokes: [{ id: 'k1', points: [[0, 0], [10, 10]], width: 2.5, stroke: '#ffffff' }],
      })),
      hasStrokesField: Object.prototype.hasOwnProperty.call(live, 'strokes'),
    };
  });
  expect(fp.hasStrokesField).toBe(true);
  expect(fp.unknown).not.toBe(fp.base);
  expect(fp.stamp).toBe(fp.base);
  expect(fp.ink).not.toBe(fp.base);
});
