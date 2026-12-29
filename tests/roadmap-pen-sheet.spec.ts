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
 * Five cases:
 *   A. a press on the pen arms the ink and opens no sheet; the arrow opens the sheet; the sheet is
 *      inside the window at 1440 and at 375, and it carries five nibs, one width and the colours,
 *      and no Shape row
 *   B. the sheet's choices reach the ink: the nib and the width land as one stroke with both on it,
 *      and survive a reload
 *   C. a nib changes the line without touching the width, and the width changes it without touching
 *      the nib: the two controls are separate, which is the whole point of five nibs and one width
 *   D. the palette is ten colours and a plus, and a palette colour reaches the ink as a token
 *   E. the shapes door beside the pen still places the plain default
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
    expect(await sheet.locator('[data-pen-nib]').count()).toBe(5);
    expect(await sheet.locator('[data-pen-width]').count()).toBe(1);
    expect(await sheet.locator('.hyt-pen-sample-line').count()).toBe(1);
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

/* the board is taller than the window once it holds a stroke, and a press aimed below the fold
   lands outside the window and draws nothing: the board's top is put near the top of the window
   before every press. scrollIntoViewIfNeeded is not enough - a board taller than the window counts
   as visible and it does nothing. */
async function boardTop(page: any) {
  await page.evaluate(() => {
    const g = document.getElementById('hyt-graph');
    if (g) window.scrollTo(0, g.getBoundingClientRect().top + window.scrollY - 80);
  });
  await page.waitForTimeout(150);
}

/* one stroke drawn across the board, and what the plan says it is */
async function drawStroke(page: any, row: number) {
  await boardTop(page);
  const board = (await page.locator('#hyt-graph').boundingBox())!;
  const x0 = board.x + 180, y0 = board.y + 200 + row * 90;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 1; i <= 24; i += 1) await page.mouse.move(x0 + i * 7, y0 + Math.sin(i / 4) * 24);
  await page.mouse.up();
  const n = row + 1;
  await expect(page.locator('#hyt-graph .hyt-ink')).toHaveCount(n, { timeout: 10000 });
  return page.evaluate((index: number) => {
    const R = (window as any).HYT_ROADMAP;
    const list = (R && R.state && R.state.strokes) || [];
    const st = list[index];
    /* .hyt-ink is the stroke's own <path>, not a wrapper around one */
    const path = document.querySelectorAll('#hyt-graph .hyt-ink')[index] as Element | null;
    return {
      width: st ? st.width : null,
      nib: st ? st.nib : null,
      stroke: st ? st.stroke : null,
      drawn: path ? path.getAttribute('stroke-width') : null,
      opacity: path ? path.getAttribute('stroke-opacity') : null,
      cap: path ? path.getAttribute('stroke-linecap') : null,
      points: st ? st.points.length : 0,
    };
  }, row);
}

test(`[${LANE}] the nib and the width reach the ink, and survive a reload`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const at = await emptyRoadmap(page);

  await page.locator('#hyt-pen-caret').click();
  const sheet = page.locator('#hyt-pen-sheet');
  /* the width is a number, typed exactly, and it belongs to no nib in particular */
  await sheet.locator('[data-pen-width]').fill('6');
  await sheet.locator('[data-pen-nib="marker"]').click();
  await expect(sheet.locator('[data-pen-nib="marker"]')).toHaveAttribute('aria-pressed', 'true');
  await sheet.locator('[data-pen-colour]').nth(1).click();
  const chosen = await sheet.locator('[data-pen-colour][aria-pressed="true"]').getAttribute('data-pen-colour');
  /* the sample draws the line before the stroke does: the marker's weight on the chosen width */
  expect(await sheet.locator('.hyt-pen-sample-line').getAttribute('stroke-width')).toBe('9');
  await sheet.locator('[data-pen-action="draw"]').click();
  await expect(sheet).toBeHidden();

  const ink = await drawStroke(page, 0);
  console.log('ink ' + JSON.stringify(ink) + ' chosen ' + chosen);
  expect(ink.width).toBe(6);
  expect(ink.nib).toBe('marker');
  expect(ink.stroke).toBe(chosen);
  expect(ink.drawn).toBe('9');
  expect(ink.opacity).toBe('0.95');
  expect(ink.cap).toBe('butt');

  await page.reload();
  await expect(page.locator('#hyt-graph .hyt-ink')).toHaveCount(1, { timeout: 25000 });
  const back = await page.evaluate(() => {
    const list = ((window as any).HYT_ROADMAP.state.strokes) || [];
    const st = list[list.length - 1];
    const path = document.querySelector('#hyt-graph .hyt-ink');
    return { width: st.width, nib: st.nib, stroke: st.stroke, drawn: path ? path.getAttribute('stroke-width') : null };
  });
  console.log('back ' + JSON.stringify(back));
  expect(back.width).toBe(6);
  expect(back.nib).toBe('marker');
  expect(back.drawn).toBe('9');

  /* and the sheet comes back set the way it was left */
  await page.locator('#hyt-pen-caret').click();
  await expect(page.locator('#hyt-pen-sheet')).toBeVisible({ timeout: 10000 });
  await expect(page.locator('#hyt-pen-sheet [data-pen-nib="marker"]')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.locator('#hyt-pen-sheet [data-pen-width]').inputValue()).toBe('6');
  expect(at.x).toBeGreaterThan(0);
});

test(`[${LANE}] a nib changes the line and the width changes the line, and neither changes the other`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const at = await emptyRoadmap(page);

  /* one width, two nibs: the same number draws a thinner line as a pencil and a fatter one as a
     marker, and the number itself is untouched by either */
  await page.locator('#hyt-pen-caret').click();
  const sheet = page.locator('#hyt-pen-sheet');
  await sheet.locator('[data-pen-width]').fill('4');
  await sheet.locator('[data-pen-nib="pen"]').click();
  await sheet.locator('[data-pen-action="draw"]').click();
  await expect(sheet).toBeHidden();
  const asPen = await drawStroke(page, 0);

  await page.locator('#hyt-pen-caret').click();
  await sheet.locator('[data-pen-nib="pencil"]').click();
  expect(await sheet.locator('[data-pen-width]').inputValue()).toBe('4');
  await sheet.locator('[data-pen-action="draw"]').click();
  await expect(sheet).toBeHidden();
  const asPencil = await drawStroke(page, 1);

  /* then one nib, two widths */
  await page.locator('#hyt-pen-caret').click();
  await sheet.locator('[data-pen-width]').fill('12');
  await expect(sheet.locator('[data-pen-nib="pencil"]')).toHaveAttribute('aria-pressed', 'true');
  await sheet.locator('[data-pen-action="draw"]').click();
  await expect(sheet).toBeHidden();
  const wider = await drawStroke(page, 2);

  console.log('nibs ' + JSON.stringify({ asPen, asPencil, wider }));
  expect(asPen.width).toBe(4);
  expect(asPencil.width).toBe(4);
  expect(asPen.drawn).toBe('4');
  expect(asPencil.drawn).toBe('2.8');
  expect(wider.drawn).toBe('8.4');
  expect(wider.nib).toBe('pencil');
  /* a pencil is lighter than a pen at the same width; the width is what the person set, not the
     weight the nib draws at */
  expect(Number(asPencil.opacity)).toBeLessThan(Number(asPen.opacity));
});

test(`[${LANE}] the palette is ten colours and a plus, and a palette colour is the ink`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await emptyRoadmap(page);

  await page.locator('#hyt-pen-caret').click();
  const sheet = page.locator('#hyt-pen-sheet');
  await expect(sheet).toBeVisible({ timeout: 10000 });

  /* ten colours a hand can tell apart, and one way out to any other */
  expect(await sheet.locator('[data-pen-colour]').count()).toBe(10);
  expect(await sheet.locator('.hyt-pen-add').count()).toBe(1);

  /* each palette colour is a token, not a hex: that is what lets the light board carry its own tone
     of the same colour. A token the stylesheet does not define would draw nothing at all. */
  const swatches = await sheet.locator('[data-pen-colour]').evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-pen-colour')));
  expect(swatches.filter((c) => c && c.indexOf('var(--pen-ink-') === 0).length).toBe(9);
  const defined = await page.evaluate((list: string[]) => {
    const cs = getComputedStyle(document.documentElement);
    return list.map((c) => {
      const name = (c.match(/var\((--[a-z0-9-]+)\)/) || [])[1] || '';
      return { name, value: name ? cs.getPropertyValue(name).trim() : '' };
    });
  }, swatches.filter((c) => c && c.indexOf('var(--pen-ink-') === 0) as string[]);
  console.log('palette ' + JSON.stringify(defined));
  expect(defined.filter((d) => !d.value).length).toBe(0);

  /* and the light board carries its own tone of the same colour: the vivid tone that reads on a dark
     board washes out on a white one, so the token answers differently there */
  const light = await page.evaluate(() => {
    const html = document.documentElement;
    const prev = html.getAttribute('data-theme');
    html.setAttribute('data-theme', 'light');
    const value = getComputedStyle(html).getPropertyValue('--pen-ink-blue').trim();
    if (prev) html.setAttribute('data-theme', prev); else html.removeAttribute('data-theme');
    return value;
  });
  console.log('light blue ' + light);
  expect(light).not.toBe('#60a5fa');
  expect(light.length).toBeGreaterThan(0);

  /* a palette colour is the ink: the stroke keeps the token, so the theme can still move it */
  await sheet.locator('[data-pen-colour]').nth(6).click();
  const chosen = await sheet.locator('[data-pen-colour][aria-pressed="true"]').getAttribute('data-pen-colour');
  expect(chosen).toContain('var(--pen-ink-');
  await sheet.locator('[data-pen-action="draw"]').click();
  await expect(sheet).toBeHidden();
  const ink = await drawStroke(page, 0);
  console.log('palette ink ' + JSON.stringify(ink));
  expect(ink.stroke).toBe(chosen);

  await page.reload();
  await expect(page.locator('#hyt-graph .hyt-ink')).toHaveCount(1, { timeout: 25000 });
  const back = await page.evaluate(() => {
    const list = ((window as any).HYT_ROADMAP.state.strokes) || [];
    const st = list[list.length - 1];
    const path = document.querySelector('#hyt-graph .hyt-ink');
    return { stroke: st.stroke, drawn: path ? path.getAttribute('stroke') : null };
  });
  expect(back.stroke).toBe(chosen);
  expect(back.drawn).toBe(chosen);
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
