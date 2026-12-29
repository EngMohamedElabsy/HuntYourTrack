import { test, expect, Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/* The canvas tools bar: four presses for the four mistakes a person makes while arranging a plan
 * by hand.
 *
 *   1. Auto-connect   joins the numbered boxes 1->2->3 in one press instead of one arrow at a time
 *   2. Auto-number    renumbers the boxes in the order they sit on the canvas
 *   3. Erase          a mode: click a box to take it off the plan
 *   4. Scissors       a mode: click a line to cut it
 *
 * What these hold it to, beyond the four actions working:
 *   - the bar is one row, sits under the top bar while the page scrolls, and is still there in
 *     full screen (the two things the owner asked for in words);
 *   - every action is undone by the page's own undo in ONE press, including the bulk connect of
 *     two arrows and the renumber of three boxes;
 *   - an action changes this plan and nothing else: the step it erases is still on offer in the
 *     ladder's own list, because a shipped track's ladder is data and the plan is the person's.
 *
 * Desktop only: the owner asked for a keyboard-and-mouse bar, and the four controls are a canvas
 * tool rather than a phone one.
 */

const TRACK = (() => {
  const file = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'frontend', 'data', 'courses-catalog.json'), 'utf8'));
  const rows = Array.isArray(file) ? file : (file.courses || []);
  return String(rows[0].track || '');
})();

const LADDER = (() => {
  const file = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'frontend', 'data', 'track-ladders.json'), 'utf8'));
  const tracks = (file.tracks || []);
  return tracks.find((t: any) => (t.courseTracks || []).indexOf(TRACK) >= 0) || tracks[0];
})();

const STORE = `hyt_roadmap_v2::guest::${TRACK}`;
const STEPS = [1, 2, 3].map((n) => `step:${LADDER.id}:${n}`);

type Seed = { nums?: Record<string, number>; seq?: number; edges?: any[]; ids?: string[] };

async function seedPlan(page: Page, seed: Seed = {}) {
  const ids = seed.ids || STEPS;
  const nums = seed.nums || { [STEPS[0]]: 1, [STEPS[1]]: 2, [STEPS[2]]: 3 };
  await page.addInitScript(([key, idsIn, ladder, track, numsIn, seqIn, edgesIn]) => {
    /* seed once: an init script runs on every navigation, and re-seeding after a change would
       overwrite the plan this test is about to reload */
    if (localStorage.getItem(key)) return;
    const pos: Record<string, { x: number; y: number }> = {};
    idsIn.forEach((id: string, i: number) => { pos[id] = { x: 36, y: 36 + i * 190 }; });
    localStorage.setItem(key, JSON.stringify({
      ids: idsIn,
      track,
      layout: 'canvas',
      pos,
      notes: {},
      custom: {},
      done: {},
      placed: {},
      cardText: {},
      cards: [],
      nums: numsIn,
      seq: seqIn,
      showNums: true,
      layers: ladder.layers.length,
      edges: edgesIn,
      view: { x: 0, y: 0, k: 1 },
      updatedAt: Date.now(),
    }));
  }, [STORE, ids, LADDER, TRACK, nums, seed.seq ?? 3, seed.edges ?? []] as const);
}

async function openPlan(page: Page, boxes = 3) {
  await page.goto('/pages/roadmap.html?track=' + encodeURIComponent(TRACK));
  await expect.poll(async () => page.locator('#hyt-graph .hyt-node.step').count(), { timeout: 45000 }).toBe(boxes);
  /* the canvas sits below the page's own heading: bring it up, and leave room for the sticky
     tools bar above it, so a click on a box is a click on the box */
  await page.evaluate(() => {
    const host = document.getElementById('hyt-graph')!;
    window.scrollTo(0, Math.max(0, host.getBoundingClientRect().top + window.scrollY - 150));
  });
  await page.waitForTimeout(250);
}

/* the boxes top to bottom, each with the number it carries */
async function badges(page: Page) {
  return page.evaluate(() => {
    const nodes = Array.from(document.querySelectorAll('#hyt-graph .hyt-node.step')) as HTMLElement[];
    return nodes
      .map((n) => ({ y: Math.round(n.getBoundingClientRect().top), num: (n.querySelector('.hyt-step-badge') as HTMLElement)?.textContent || '' }))
      .sort((a, b) => a.y - b.y)
      .map((n) => n.num);
  });
}

async function planState(page: Page) {
  return page.evaluate(() => {
    const s = (window as any).HYT_ROADMAP.state;
    return { ids: s.ids.slice(), nums: { ...s.nums }, seq: s.seq, edges: s.edges.map((e: any) => ({ from: e.from, to: e.to, rel: e.rel })) };
  });
}

/* the shipped ladder exactly as the page reads it, so a test can hold the tools to the rule that
   the ladder a track ships is data and the plan is the person's */
async function ladderFile(page: Page) {
  return page.evaluate(async (ladderId) => {
    const res = await fetch('../data/track-ladders.json');
    const file = await res.json();
    const ladder = (file.tracks || []).find((t: any) => t.id === ladderId);
    return JSON.stringify(ladder || null);
  }, LADDER.id);
}

/* a point on the drawn line itself: the arrow is a 22px stroke along a curve, so the middle of its
   bounding box is usually not on it, and a click there would pan the canvas instead */
async function pointOnEdge(page: Page) {
  return page.evaluate(() => {
    const p = document.querySelector('#hyt-graph .hyt-edge-hit') as SVGPathElement | null;
    if (!p) return null;
    const m = p.getScreenCTM();
    if (!m) return null;
    const local = p.getPointAtLength(p.getTotalLength() / 2);
    const out = new DOMPoint(local.x, local.y).matrixTransform(m);
    return { x: out.x, y: out.y };
  });
}

test.beforeEach(async ({}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'the canvas tools bar is a keyboard-and-mouse control');
});

test('the bar is one row, sits under the top bar, and is still there in full screen', async ({ page }) => {
  await seedPlan(page);
  await openPlan(page);

  /* The bar carries every tool the page has, in one visual language: undo and redo, then the
     drawing tools, then the shape of the board, then the view. A control that is a mode on the
     canvas only (tidy, notes, zoom) is on it too, because this test draws the free canvas. */
  const buttons = page.locator('.hyt-tools-bar .hyt-tool-btn');
  const visible = page.locator('.hyt-tools-bar .hyt-tool-btn:not([hidden])');
  /* Twenty-three: the blocks rail toggle (the control that opens the rail a course is dragged from -
     added with the rail on 24 December, and missing from this list until 25 December, which is why
     the count was one short), the drawing tools, the text tool, the five plain shapes, the pen (its
     sheet chooses shape, size and colour before the shape goes down), the one numbers toggle (the
     separate "#" that renumbered is gone - pressing the toggle is what numbers the boxes), the three
     board shapes and full screen. Help is gone (its words live in each control's tooltip) and zoom
     lives in the graph's own corner, which is not this bar. The count is exact on purpose: "at least"
     would stop noticing a control that disappeared. */
  /* Nineteen, and the number moved for a reason worth keeping beside it. It was twenty-three from
     the pen's sheet until 53d90e415, where the five plain shapes - rectangle, diamond, ellipse, line,
     arrow, five buttons in one row - became one Shapes door with the same five shapes behind it, on
     the same keys. That is 23 - 5 + 1 = 19, and the bar is not missing anything: the snapshot this
     case failed on names all nineteen, the Shapes door among them. The count stays exact, because
     "at least" would stop noticing a control that disappeared; what it measures now is the bar the
     product has. */
  await expect(buttons).toHaveCount(19);
  await expect(visible).toHaveCount(19);
  const boxes = await visible.evaluateAll((els) => els.map((e) => {
    const r = e.getBoundingClientRect();
    return { top: Math.round(r.top), left: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height) };
  }));
  /* one row: every control on the same line, every one the same size, and a bar no taller than a
     row of them. An icon where its neighbour is a word was the fault this bar was rebuilt for, so
     the sizes are asserted rather than only the line. */
  for (const b of boxes) expect(Math.abs(b.top - boxes[0].top)).toBeLessThanOrEqual(1);
  expect(new Set(boxes.map((b) => b.left)).size).toBe(19);
  expect(new Set(boxes.map((b) => `${b.w}x${b.h}`)).size).toBe(1);
  /* every control has a real name, not a glyph a screen reader reads as nothing */
  for (const name of await visible.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') || ''))) {
    expect(name.trim().length).toBeGreaterThan(3);
  }
  await expect(page.locator('#hyt-undo')).toBeVisible();
  await expect(page.locator('#hyt-redo')).toBeVisible();
  await expect(page.locator('#hyt-tool-join')).toBeVisible();
  await expect(page.locator('#hyt-tidy')).toBeVisible();
  const bar = await page.locator('.hyt-tools-bar').boundingBox();
  expect(bar!.height).toBeLessThan(48);

  /* scrolled down the page, the bar is pinned directly under the 64px site bar rather than
     scrolling away from the canvas it works on */
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(250);
  const pinned = await page.locator('.hyt-tools-bar').boundingBox();
  expect(pinned!.y).toBeGreaterThanOrEqual(60);
  expect(pinned!.y).toBeLessThanOrEqual(70);
  await page.evaluate(() => window.scrollTo(0, 0));

  /* full screen keeps the bar: the panel is the screen, and the bar is its first row */
  await page.locator('#hyt-full').click();
  await expect(page.locator('#hyt-plan-panel')).toHaveClass(/is-full/);
  await expect(page.locator('.hyt-tools-bar')).toBeVisible();
  await expect(page.locator('#hyt-tool-connect')).toBeVisible();
  const fullBar = await page.locator('.hyt-tools-bar').boundingBox();
  expect(fullBar!.y).toBeLessThan(40);

  await page.keyboard.press('Escape');
  await expect(page.locator('#hyt-plan-panel')).not.toHaveClass(/is-full/);
  await expect(page.locator('.hyt-tools-bar')).toBeVisible();
});

test('auto-connect joins the numbered boxes in number order, and one undo takes the whole sequence back', async ({ page }) => {
  await seedPlan(page);
  await openPlan(page);
  await expect(page.locator('#hyt-graph g.hyt-edge')).toHaveCount(0);

  await page.locator('#hyt-tool-connect').click();
  await expect(page.locator('#hyt-graph g.hyt-edge')).toHaveCount(2);
  const wired = await planState(page);
  expect(wired.edges).toEqual([
    { from: STEPS[0], to: STEPS[1], rel: 'order' },
    { from: STEPS[1], to: STEPS[2], rel: 'order' },
  ]);
  await expect(page.locator('#hyt-rm-status')).toContainText('Joined 2 pairs of numbered boxes');

  /* one press of the page's own undo takes back the whole sequence, not one arrow of it */
  await page.keyboard.press('Control+z');
  await expect(page.locator('#hyt-graph g.hyt-edge')).toHaveCount(0);
  expect((await planState(page)).edges).toEqual([]);

  /* a second press has nothing left to join */
  await page.locator('#hyt-tool-connect').click();
  await expect(page.locator('#hyt-graph g.hyt-edge')).toHaveCount(2);
  await page.locator('#hyt-tool-connect').click();
  await expect(page.locator('#hyt-rm-status')).toContainText('already joined');
  await expect(page.locator('#hyt-graph g.hyt-edge')).toHaveCount(2);
});

test('auto-connect refuses when there is not a numbered pair to join', async ({ page }) => {
  await seedPlan(page, { ids: [STEPS[0]], nums: { [STEPS[0]]: 1 }, seq: 1 });
  await openPlan(page, 1);

  await page.locator('#hyt-tool-connect').click();
  await expect(page.locator('#hyt-rm-status')).toContainText('Two numbered boxes are needed');
  await expect(page.locator('#hyt-graph g.hyt-edge')).toHaveCount(0);
});

test('the numbers toggle numbers the boxes in the order they sit, and undo puts the old numbers back', async ({ page }) => {
  await seedPlan(page, { nums: { [STEPS[0]]: 5, [STEPS[1]]: 3, [STEPS[2]]: 9 }, seq: 9 });
  await openPlan(page);
  expect(await badges(page)).toEqual(['5', '3', '9']);

  /* One control, two states. The numbers are on when the plan opens, so the first press takes them
     off and the second puts them back - and putting them back is what numbers the boxes in the
     order they sit. The "#" that renumbered on its own is gone. */
  const toggle = page.locator('#hyt-numbers-toggle');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => badges(page)).toEqual(['1', '2', '3']);
  const after = await planState(page);
  expect(after.nums).toEqual({ [STEPS[0]]: 1, [STEPS[1]]: 2, [STEPS[2]]: 3 });
  expect(after.seq).toBe(3);
  await expect(page.locator('#hyt-rm-status')).toContainText('Renumbered 3 boxes');

  /* the numbers are the person's too: one undo puts back the numbers that were there */
  await page.keyboard.press('Control+z');
  await expect.poll(async () => badges(page)).toEqual(['5', '3', '9']);
  const back = await planState(page);
  expect(back.nums).toEqual({ [STEPS[0]]: 5, [STEPS[1]]: 3, [STEPS[2]]: 9 });
  expect(back.seq).toBe(9);
});

test('erase takes a box off the plan, keeps the step on offer, and undo brings the box back', async ({ page }) => {
  await seedPlan(page);
  await openPlan(page);
  const shippedBefore = await ladderFile(page);

  await page.locator('#hyt-tool-erase').click();
  await expect(page.locator('#hyt-tool-erase')).toHaveAttribute('aria-pressed', 'true');

  const second = await page.locator('#hyt-graph .hyt-node.step').nth(1).boundingBox();
  if (!second) throw new Error('no second box to erase');
  await page.mouse.click(second.x + 26, second.y + 26);
  await expect.poll(async () => page.locator('#hyt-graph .hyt-node.step').count(), { timeout: 15000 }).toBe(2);

  const gone = await planState(page);
  expect(gone.ids).toEqual([STEPS[0], STEPS[2]]);
  /* the plan lost a box; the shipped ladder did not. The tool edits the person's plan and writes
     it to their own record, and the track's ladder is data that is only ever read here */
  expect(await ladderFile(page)).toBe(shippedBefore);
  const saved = await page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw).ids : null;
  }, STORE);
  expect(saved).toEqual([STEPS[0], STEPS[2]]);

  await page.keyboard.press('Control+z');
  await expect.poll(async () => page.locator('#hyt-graph .hyt-node.step').count(), { timeout: 15000 }).toBe(3);
  expect((await planState(page)).ids).toEqual(STEPS);
});

test('scissors cuts a line, and says so when there is no line to cut', async ({ page }) => {
  await seedPlan(page, {
    edges: [
      { id: 'e1', from: STEPS[0], to: STEPS[1], rel: 'order', chain: false },
      { id: 'e2', from: STEPS[1], to: STEPS[2], rel: 'order', chain: false },
    ],
  });
  await openPlan(page);
  await expect(page.locator('#hyt-graph g.hyt-edge')).toHaveCount(2);

  await page.locator('#hyt-tool-cut').click();
  await expect(page.locator('#hyt-tool-cut')).toHaveAttribute('aria-pressed', 'true');
  const firstCut = await pointOnEdge(page);
  if (!firstCut) throw new Error('no line to click');
  await page.mouse.click(firstCut.x, firstCut.y);
  await expect(page.locator('#hyt-graph g.hyt-edge')).toHaveCount(1);
  /* the line that went says which line it was, and offers the page's own undo */
  await expect(page.locator('#hyt-rm-status .hyt-status-action')).toHaveText('Undo');

  /* the cut is undone like any other change to the plan */
  await page.keyboard.press('Control+z');
  await expect(page.locator('#hyt-graph g.hyt-edge')).toHaveCount(2);

  /* Escape stops the mode, and the page stays where it is */
  await page.keyboard.press('Escape');
  await expect(page.locator('#hyt-tool-cut')).toHaveAttribute('aria-pressed', 'false');

  /* the rest of the lines go the same way, and with no line left the scissors refuse instead of
     arming, so a mode nobody can use is never left switched on */
  await page.locator('#hyt-tool-cut').click();
  let at = await pointOnEdge(page);
  if (!at) throw new Error('no line to click');
  await page.mouse.click(at.x, at.y);
  await expect(page.locator('#hyt-graph g.hyt-edge')).toHaveCount(1);
  at = await pointOnEdge(page);
  if (!at) throw new Error('no line to click');
  await page.mouse.click(at.x, at.y);
  await expect(page.locator('#hyt-graph g.hyt-edge')).toHaveCount(0);
  await page.locator('#hyt-tool-cut').click();   // the mode is still armed: this stops it
  await expect(page.locator('#hyt-tool-cut')).toHaveAttribute('aria-pressed', 'false');
  await page.locator('#hyt-tool-cut').click();   // nothing to cut, so it says so and stays off
  await expect(page.locator('#hyt-rm-status')).toContainText('There is no line on this plan to cut');
  await expect(page.locator('#hyt-tool-cut')).toHaveAttribute('aria-pressed', 'false');
});
