import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';
import { announceOrigin } from './support/origin';

/* The pen's own sheet, held to the pattern the owner named: one button with an arrow beside it.
 *
 * The pen was a shape placer when these cases were first written - pressing it opened a sheet and
 * the sheet put shapes down. It is an ink tool now: a press on the pen arms the ink and opens
 * nothing, and the arrow beside it is the sheet's door. This file asserts THAT, because the version
 * of it that asserted the old behaviour is what quietly turned the pen back into a sheet-opener in
 * the red list: a spec that encodes yesterday's shape is a spec that argues against today's.
 *
 * Three cases:
 *   A. a press on the pen arms the ink and opens no sheet; the arrow opens the sheet; the sheet is
 *      inside the window at 1440 and at 375, and it carries width and colour and no Shape row
 *   B. the sheet's choices reach the ink: Large and a colour land as a 4px stroke in that colour,
 *      and survive a reload
 *   C. the shapes door beside the pen still places the plain default
 */

const SITE = process.env.ROADMAP_PEN_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';
const LANE = process.env.ROADMAP_PEN_TEST_ORIGIN ? 'app' : 'lite';

test.beforeEach(({}, testInfo) => {
  announceOrigin(testInfo, SITE, LANE === 'lite' ? 'lite' : 'the app named by ROADMAP_PEN_TEST_ORIGIN');
});

async function freshAccount(label: string) {
  const email = label + '.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Pen Student', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  const token = (await reg.json()).token as string;
  return { email, token };
}

/* The saved plan is the answer, not the DOM: a shape the person can see but the plan did not keep
   would be gone on the next load. So every assertion reads state.shapes, and the DOM is read beside
   it only to prove the two agree. */
const readShapes = (page: any) => page.evaluate(() => {
  const R = (window as any).HYT_ROADMAP;
  const list = (R && R.state && R.state.shapes) || [];
  return {
    count: list.length,
    last: list.length ? list[list.length - 1] : null,
    nodes: document.querySelectorAll('#hyt-graph .hyt-shape').length,
    ink: (() => {
      const node = document.querySelectorAll('#hyt-graph .hyt-shape');
      const n = node[node.length - 1];
      if (!n) return null;
      const inner = n.querySelector('svg > *');
      return {
        tag: inner ? inner.tagName.toLowerCase() : '',
        stroke: inner ? (inner as any).style.stroke : '',
        strokeWidth: inner ? (inner as any).style.strokeWidth : '',
      };
    })(),
  };
});

async function emptyRoadmap(page: any) {
  const { email } = await freshAccount('pen');
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.locator('#hyt-graph')).toBeVisible({ timeout: 25000 });
  /* the empty board offers its first-box button in the middle; the pen's shape goes near the
     bottom right, so the press lands on the board itself */
  const box = await page.locator('#hyt-graph').boundingBox();
  return { x: Math.round((box?.width || 900) * 0.72), y: Math.round((box?.height || 700) * 0.78) };
}

test.setTimeout(90_000);

for (const [width, height] of [[1440, 900], [375, 812]] as const) {
  test(`[${LANE}] the pen's press arms the ink and its arrow opens the sheet, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await emptyRoadmap(page);

    /* A press on the pen is the tool being taken up, not a form being opened: the ink is armed and
       no sheet appears. If this ever fails, the pen has been turned back into a sheet-opener. */
    await page.locator('#hyt-tool-pen').click();
    await expect(page.locator('#hyt-tool-pen')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#hyt-tool-pen')).toHaveClass(/is-on/);
    await expect(page.locator('#hyt-pen-sheet')).toBeHidden();
    await expect(page.locator('#hyt-tool-pen')).toHaveAttribute('aria-expanded', 'false');

    /* the arrow is the sheet's door, and the sheet is inside the window at this width */
    await page.locator('#hyt-pen-caret').click();
    const sheet = page.locator('#hyt-pen-sheet');
    await expect(sheet).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#hyt-tool-pen')).toHaveAttribute('aria-expanded', 'true');

    const rect = await sheet.boundingBox();
    expect(rect).not.toBeNull();
    expect(rect!.x).toBeGreaterThanOrEqual(0);
    expect(rect!.y).toBeGreaterThanOrEqual(0);
    expect(rect!.x + rect!.width).toBeLessThanOrEqual(width + 0.5);
    expect(rect!.y + rect!.height).toBeLessThanOrEqual(height + 0.5);
    console.log(`sheet ${width} ` + JSON.stringify(rect));

    /* width and colour, and no Shape row: shapes are the door beside the pen */
    expect(await sheet.locator('[data-pen-size]').count()).toBe(3);
    expect(await sheet.locator('[data-pen-colour]').count()).toBeGreaterThan(2);
    expect(await sheet.locator('[data-pen-shape]').count()).toBe(0);

    await page.screenshot({ path: shot(`pen-sheet-${width}.png`), fullPage: false });

    /* the x closes it, and the arrow opens it again */
    await sheet.locator('[data-pen-action="close"]').click();
    await expect(sheet).toBeHidden();
    await expect(page.locator('#hyt-tool-pen')).toHaveAttribute('aria-expanded', 'false');
    await page.locator('#hyt-pen-caret').click();
    await expect(sheet).toBeVisible();
  });
}

test(`[${LANE}] the sheet's width and colour reach the ink, and survive a reload`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const at = await emptyRoadmap(page);

  await page.locator('#hyt-pen-caret').click();
  const sheet = page.locator('#hyt-pen-sheet');
  await sheet.locator('[data-pen-size="l"]').click();
  await sheet.locator('[data-pen-colour]').nth(1).click();
  const chosen = await sheet.locator('[data-pen-colour][aria-pressed="true"]').getAttribute('data-pen-colour');
  await sheet.locator('[data-pen-action="draw"]').click();
  await expect(sheet).toBeHidden();

  const board = (await page.locator('#hyt-graph').boundingBox())!;
  const x0 = board.x + 220, y0 = board.y + 240;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 1; i <= 24; i += 1) await page.mouse.move(x0 + i * 7, y0 + Math.sin(i / 4) * 30);
  await page.mouse.up();
  await expect(page.locator('#hyt-graph .hyt-ink')).toHaveCount(1, { timeout: 10000 });

  const ink = await page.evaluate(() => {
    const list = ((window as any).HYT_ROADMAP.state.strokes) || [];
    const s = list[list.length - 1];
    return { count: list.length, width: s.width, stroke: s.stroke, points: s.points.length };
  });
  console.log('ink ' + JSON.stringify(ink) + ' chosen ' + chosen);
  expect(ink.count).toBe(1);
  expect(ink.width).toBe(4);
  expect(ink.stroke).toBe(chosen);

  await page.reload();
  await expect(page.locator('#hyt-graph .hyt-ink')).toHaveCount(1, { timeout: 25000 });
  const back = await page.evaluate(() => {
    const list = ((window as any).HYT_ROADMAP.state.strokes) || [];
    const s = list[list.length - 1];
    return { width: s.width, stroke: s.stroke };
  });
  expect(back.width).toBe(4);
  expect(back.stroke).toBe(chosen);
  expect(at.x).toBeGreaterThan(0);
});

test(`[${LANE}] the shapes door still places the plain default`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const at = await emptyRoadmap(page);

  /* the pen draws now, so a plain shape comes from the door beside it - and what it places is the
     same plain default it has always placed: default width, default size, default ink, no fill */
  await page.locator('#hyt-tool-shapes').click();
  await page.locator('#hyt-shapes-sheet #hyt-tool-rect').click();
  await page.locator('#hyt-graph').click({ position: { x: Math.max(80, at.x - 260), y: at.y } });
  await expect(page.locator('#hyt-graph .hyt-shape')).toHaveCount(1, { timeout: 10000 });

  const placed = await readShapes(page);
  console.log('placed ' + JSON.stringify(placed));
  expect(placed.count).toBe(1);
  expect(placed.last.kind).toBe('rect');
  expect(placed.last.width).toBe(2);
  expect(placed.last.w).toBe(180);
  expect(placed.last.stroke).toBe('var(--color-foreground)');
  expect(placed.last.bg).toBe('transparent');
});
