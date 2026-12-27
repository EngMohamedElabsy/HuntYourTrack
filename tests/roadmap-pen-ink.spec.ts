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
     are measured from a board whose top is near the top of the window, or a stroke drawn 200px into
     the board lands below the fold and every press aimed at it afterwards lands outside the window.
     scrollIntoViewIfNeeded is not enough - the board is taller than the window, so it counts as
     visible and does nothing. */
  await page.evaluate(() => {
    const g = document.getElementById('hyt-graph');
    if (g) window.scrollTo(0, g.getBoundingClientRect().top + window.scrollY - 80);
  });
  await page.waitForTimeout(200);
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
  expect(await sheet.locator('[data-pen-nib]').count()).toBe(5);
  expect(await sheet.locator('[data-pen-width]').count()).toBe(1);
  expect(await sheet.locator('[data-pen-colour]').count()).toBeGreaterThan(2);
  await expect(sheet.locator('[data-pen-action="draw"]')).toHaveText('Draw');

  await sheet.locator('[data-pen-width]').fill('6');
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
  expect(ink.width).toBe(6);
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

/* ── what using the pen turned up ─────────────────────────────────────────────
 * Five faults found by drawing with the live pen rather than by testing it: undo did not take a
 * stroke back, the eraser could not remove one, Clear roadmap left the ink on the board, a plan
 * holding only ink had an eraser that could not be pressed, and the pen forgot its colour and width
 * on every visit. They are one cause - ink was a first-class thing in the saved plan and a stranger
 * to everything that manipulates the plan - so each case reads BOTH answers: the canvas, and the
 * plan as it is stored. A proof that only checks the canvas misses the plan, and the other way
 * round misses the canvas, and tonight's whole history is those two disagreeing. */

/* When one of these cases goes red, read the failure before the assertion: a case that TIMED OUT
   on a press is a question about whether the thing could be reached - it was off the window, under
   something, or disabled - and not about the state it was going to assert. Two of tonight's reds
   were exactly that, and one of them was a real fault the assertion could never have named. */
/** the plan as this browser has it stored, whichever key holds it */
const stored = (page: any) => page.evaluate(() => {
  for (let i = 0; i < localStorage.length; i += 1) {
    const k = localStorage.key(i)!;
    try {
      const v = JSON.parse(localStorage.getItem(k)!);
      if (v && typeof v === 'object' && Object.prototype.hasOwnProperty.call(v, 'strokes')) {
        return { key: k, strokes: (v.strokes || []).length, ids: (v.ids || []).length };
      }
    } catch (e) { /* not a plan */ }
  }
  return null;
});

async function oneStroke(page: any) {
  const b = await board(page);
  const x0 = b.x + 140, y0 = b.y + 200;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 1; i <= 24; i += 1) await page.mouse.move(x0 + i * 8, y0 + Math.sin(i / 3) * 26);
  await page.mouse.up();
  await expect(page.locator('#hyt-graph .hyt-ink')).toHaveCount(1, { timeout: 10000 });
  return b;
}

test(`[${LANE}] undo takes a stroke back, off the canvas and out of the plan`, async ({ page }) => {
  await oneStroke(page);
  expect((await stored(page))!.strokes).toBe(1);

  /* the page puts the caret in the course search on load, and a keyboard shortcut typed into a field
     belongs to the field: the pen is put down and the board is pressed first, which is where a
     person's hands are when they press Ctrl+Z */
  await page.locator('#hyt-tool-pen').click();
  await page.locator('#hyt-graph').click({ position: { x: 40, y: 40 } });
  await page.keyboard.press('Control+z');
  await expect(page.locator('#hyt-graph .hyt-ink')).toHaveCount(0, { timeout: 10000 });
  expect((await readInk(page)).count).toBe(0);
  expect((await stored(page))!.strokes).toBe(0);
});

test(`[${LANE}] the eraser takes a stroke off the canvas and out of the plan`, async ({ page }) => {
  const b = await oneStroke(page);
  await page.locator('#hyt-tool-erase').click();
  /* A point that is actually ON the stroke, not the middle of its box: the ink answers the pointer
     along the line itself, and the middle of a curve's box is empty space. The point is computed
     from the stroke's own board coordinates and the canvas as it stands now, and it is checked
     against what is under it before it is pressed - a page that scrolled between the drawing and
     this press produces a point that is right in the plan's space and wrong on the screen, which
     looks exactly like a click landing somewhere else. */
  const onLine = await page.evaluate(() => {
    const R = (window as any).HYT_ROADMAP;
    const s = (R.state.strokes || [])[0];
    const p = s.points[Math.floor(s.points.length / 2)];
    const cv = document.querySelector('.hyt-cv') as HTMLElement;
    const r = cv.getBoundingClientRect();
    const v = R.state.view;
    let x = r.left + v.x + p[0] * v.k;
    let y = r.top + v.y + p[1] * v.k;
    const off = y - window.innerHeight / 2;
    if (Math.abs(off) > 200) {
      window.scrollBy(0, off);
      const r2 = cv.getBoundingClientRect();
      x = r2.left + v.x + p[0] * v.k;
      y = r2.top + v.y + p[1] * v.k;
    }
    const under = document.elementFromPoint(x, y);
    return { x, y, under: under ? under.tagName + '|' + (under.getAttribute('class') || '') : 'none' };
  });
  console.log('erase at ' + JSON.stringify(onLine));
  expect(onLine.under).toContain('hyt-ink');
  await page.mouse.click(onLine.x, onLine.y);

  await expect(page.locator('#hyt-graph .hyt-ink')).toHaveCount(0, { timeout: 10000 });
  expect((await readInk(page)).count).toBe(0);
  expect((await stored(page))!.strokes).toBe(0);
  expect(b.width).toBeGreaterThan(0);
});

test(`[${LANE}] Clear roadmap takes the ink with it`, async ({ page }) => {
  await oneStroke(page);
  expect((await stored(page))!.strokes).toBe(1);

  await page.locator('#hyt-rm-clear').click();
  await expect(page.locator('#hyt-graph .hyt-ink')).toHaveCount(0, { timeout: 10000 });
  expect((await readInk(page)).count).toBe(0);
  expect((await stored(page))!.strokes).toBe(0);
});

test(`[${LANE}] a plan holding only ink still has an eraser that can be pressed`, async ({ page }) => {
  /* no boxes, no notes: the only thing on the board is the stroke */
  await oneStroke(page);
  expect((await stored(page))!.ids).toBe(0);
  await expect(page.locator('#hyt-tool-erase')).toBeEnabled();
});

test(`[${LANE}] the pen remembers its colour and width across a reload`, async ({ page }) => {
  await board(page);
  await page.locator('#hyt-pen-caret').click();
  const sheet = page.locator('#hyt-pen-sheet');
  await expect(sheet).toBeVisible();
  await sheet.locator('[data-pen-width]').fill('7');
  await sheet.locator('[data-pen-nib="brush"]').click();
  await sheet.locator('[data-pen-colour]').nth(2).click();
  const chosen = await sheet.locator('[data-pen-colour][aria-pressed="true"]').getAttribute('data-pen-colour');
  await sheet.locator('[data-pen-action="close"]').click();

  await page.reload();
  await expect(page.locator('#hyt-graph')).toBeVisible({ timeout: 25000 });
  await page.waitForTimeout(1200);
  await page.locator('#hyt-pen-caret').click();
  await expect(page.locator('#hyt-pen-sheet')).toBeVisible({ timeout: 10000 });
  await expect(page.locator('#hyt-pen-sheet [data-pen-nib="brush"]')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.locator('#hyt-pen-sheet [data-pen-width]').inputValue()).toBe('7');
  await expect(page.locator(`#hyt-pen-sheet [data-pen-colour="${chosen}"]`)).toHaveAttribute('aria-pressed', 'true');
});
