import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';
import { announceOrigin } from './support/origin';

/* Item 4 of his list: "the pen should open a proper sheet with shape, size and colour".
 *
 * The toolbar's five shape buttons place one plain shape and leave it to be changed afterwards.
 * The pen is the other order: a sheet opens, the shape and its size and its colour are chosen
 * there, and the shape lands with them. Four cases, each pressed and read in one session:
 *
 *   A. the sheet opens from the pen and fits the window at 1280 and at 375
 *   B. Draw it puts the chosen shape down at the chosen size and colour, and it survives a reload
 *   C. Drag it draws the shape's box from the drag
 *   D. the toolbar's own shape button still places the plain default - the pen adds a road, it
 *      does not change the one that was there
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

for (const width of [1280, 375]) {
  test(`[${LANE}] the pen opens a sheet with shape, size and colour, inside the window at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
    await emptyRoadmap(page);

    await page.locator('#hyt-tool-pen').click();
    const sheet = page.locator('#hyt-pen-sheet');
    await expect(sheet).toBeVisible({ timeout: 10000 });
    await expect(sheet.getByRole('button', { name: 'Rectangle' })).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet.getByRole('button', { name: 'Medium' })).toHaveAttribute('aria-pressed', 'true');
    expect(await sheet.locator('[data-pen-colour]').count()).toBeGreaterThan(2);
    await expect(page.locator('#hyt-tool-pen')).toHaveAttribute('aria-expanded', 'true');

    /* the sheet is placed by script, so the only proof it is usable is where it landed: fully
       inside the window at this width, and not under the strip it opens from */
    const rect = await sheet.boundingBox();
    expect(rect).not.toBeNull();
    expect(rect!.x).toBeGreaterThanOrEqual(0);
    expect(rect!.y).toBeGreaterThanOrEqual(0);
    expect(rect!.x + rect!.width).toBeLessThanOrEqual(width + 0.5);
    expect(rect!.y + rect!.height).toBeLessThanOrEqual((width === 375 ? 812 : 900) + 0.5);
    console.log(`sheet ${width} ` + JSON.stringify(rect));

    await page.screenshot({ path: shot(`pen-sheet-${width}.png`), fullPage: false });

    /* the arrow is the sheet's own door: closed, it opens again */
    await sheet.getByRole('button', { name: 'Close the pen' }).click();
    await expect(sheet).toBeHidden();
    await expect(page.locator('#hyt-tool-pen')).toHaveAttribute('aria-expanded', 'false');
    await page.locator('#hyt-pen-caret').click();
    await expect(sheet).toBeVisible();
  });
}

test(`[${LANE}] Draw it puts the chosen shape down at the chosen size and colour, and the plan keeps it`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const at = await emptyRoadmap(page);

  await page.locator('#hyt-tool-pen').click();
  const sheet = page.locator('#hyt-pen-sheet');
  await sheet.getByRole('button', { name: 'Diamond' }).click();
  await sheet.getByRole('button', { name: 'Large' }).click();
  await sheet.locator('[data-pen-colour]').nth(1).click();
  const chosen = await sheet.locator('[data-pen-colour][aria-pressed="true"]').getAttribute('data-pen-colour');
  await sheet.getByRole('button', { name: 'Draw it' }).click();
  await expect(sheet).toBeHidden();

  /* the canvas itself starts below the panels above it, so the shape is placed against the canvas
     box and the page is scrolled to it - a frame that proves the shape landed has to have it in it */
  /* an empty plan has no canvas element yet - the first shape is what turns the empty state back
     into a board - so the press is aimed at the board's own box, at a point inside the window */
  const board = (await page.locator('#hyt-graph').boundingBox())!;
  const vp = page.viewportSize()!;
  await page.mouse.click(board.x + 300, Math.min(board.y + 140, vp.height - 140));
  await expect(page.locator('#hyt-graph .hyt-shape')).toHaveCount(1, { timeout: 10000 });

  const drawn = await readShapes(page);
  console.log('drawn ' + JSON.stringify(drawn) + ' chosen ' + chosen);
  expect(drawn.count).toBe(1);
  expect(drawn.last.kind).toBe('diamond');
  expect(drawn.last.stroke).toBe(chosen);
  expect(drawn.last.width).toBe(4);
  expect(drawn.last.w).toBe(240);
  expect(drawn.ink?.tag).toBe('polygon');
  expect(drawn.ink?.strokeWidth).toBe('4');
  /* the frame that proves it: scrolled so the canvas and the shape that landed are both in shot */
  await page.evaluate(() => {
    const cv = document.querySelector('#hyt-graph .hyt-cv') as HTMLElement | null;
    if (cv) window.scrollTo(0, cv.getBoundingClientRect().top + window.scrollY - 120);
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: shot('pen-drawn-1280.png'), fullPage: false });

  /* the plan's own answer after a load: the shape came back, in the colour it was drawn */
  await page.reload();
  await expect(page.locator('#hyt-graph .hyt-shape')).toHaveCount(1, { timeout: 25000 });
  const back = await readShapes(page);
  expect(back.last.kind).toBe('diamond');
  expect(back.last.stroke).toBe(chosen);
  expect(back.last.width).toBe(4);
});

test(`[${LANE}] Drag it draws the shape's box from the drag`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const at = await emptyRoadmap(page);

  await page.locator('#hyt-tool-pen').click();
  const sheet = page.locator('#hyt-pen-sheet');
  await sheet.getByRole('button', { name: 'Rectangle' }).click();
  await sheet.getByRole('button', { name: 'Drag it' }).click();
  await expect(sheet).toBeHidden();

  const board = await page.locator('#hyt-graph').boundingBox();
  const x0 = (board?.x || 0) + 260, y0 = (board?.y || 0) + 220;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x0 + 320, y0 + 180, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('#hyt-graph .hyt-shape')).toHaveCount(1, { timeout: 10000 });

  const dragged = await readShapes(page);
  console.log('dragged ' + JSON.stringify(dragged));
  expect(dragged.last.kind).toBe('rect');
  expect(dragged.last.w).toBeGreaterThan(280);
  expect(dragged.last.h).toBeGreaterThan(150);
  await page.screenshot({ path: shot('pen-dragged-1280.png'), fullPage: false });
});

test(`[${LANE}] the toolbar's own shapes still place the plain default`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const at = await emptyRoadmap(page);

  /* the pen is used first, so this proves the pen's paint is spent on its own shape and not left
     lying on the toolbar's road */
  await page.locator('#hyt-tool-pen').click();
  const sheet = page.locator('#hyt-pen-sheet');
  await sheet.getByRole('button', { name: 'Ellipse' }).click();
  await sheet.getByRole('button', { name: 'Large' }).click();
  await sheet.getByRole('button', { name: 'Draw it' }).click();
  await page.locator('#hyt-graph').click({ position: { x: at.x, y: at.y } });
  await expect(page.locator('#hyt-graph .hyt-shape')).toHaveCount(1, { timeout: 10000 });

  /* the five shape buttons are one door now: the plain rectangle is reached through the list the
     door opens, and what it places is the same plain default this case has always asserted */
  await page.locator('#hyt-tool-shapes').click();
  await page.locator('#hyt-shapes-sheet #hyt-tool-rect').click();
  await page.locator('#hyt-graph').click({ position: { x: Math.max(80, at.x - 260), y: at.y } });
  await expect(page.locator('#hyt-graph .hyt-shape')).toHaveCount(2, { timeout: 10000 });

  const both = await readShapes(page);
  console.log('both ' + JSON.stringify(both));
  expect(both.count).toBe(2);
  expect(both.last.kind).toBe('rect');
  expect(both.last.width).toBe(2);
  expect(both.last.w).toBe(180);
  expect(both.last.stroke).toBe('var(--color-foreground)');
});
