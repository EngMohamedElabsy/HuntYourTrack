import { test, expect, Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/* Where a box is drawn is where the person put it.
 *
 * The defect was not the drop arithmetic: worldPoint() divides by the scale in force, so a drop
 * landed under the pointer at any scale. It was that the scale changed afterwards. boot() ended
 * with `else ensureVisibleView()`, which re-fitted on every load, and the resize handler re-fitted
 * 220ms after any resize; a plan left at 100% therefore came back at the 62% floor as soon as its
 * content was wider than the canvas, and the box a person had just placed was drawn up and to the
 * left of the point they dropped it on, clipped at the canvas edge. At 390 that is every drop
 * near the right edge.
 *
 * The rule these hold is the one the report stated: a box dropped at a point on the canvas is
 * drawn at that point, at any scale, at any width, and it is still there after a reload. The
 * reload assertion is the box's drawn position, not the view object, because a stored view that is
 * restored and then panned would still pass a check on the view alone.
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
const STEP = `step:${LADDER.id}:1`;

/* one box, at a known place, at 1:1, and no view of its own to fall back on */
async function seedOneBox(page: Page, k = 1) {
  await page.addInitScript(([key, id, track, scale]) => {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, JSON.stringify({
      ids: [id],
      track,
      layout: 'canvas',
      pos: { [id]: { x: 36, y: 36 } },
      notes: {},
      custom: {},
      nums: { [id]: 1 },
      seq: 1,
      showNums: true,
      layers: 1,
      edges: [],
      view: { x: 6, y: 54, k: scale },
      updatedAt: Date.now(),
    }));
  }, [STORE, STEP, TRACK, k] as const);
}

type Facts = {
  k: number; view: { x: number; y: number }; pos: { x: number; y: number } | null;
  card: { left: number; top: number; w: number; h: number };
  canvas: { left: number; top: number; w: number; h: number };
  zoom: string;
};

/* the box is the element that carries the id and is the one the view transform moves: the
   article inside it is inset by the port and its padding, so measuring that would report a
   constant offset as if it were a coordinate error */
const BOX = '#hyt-graph .hyt-cnode[data-id]';

async function facts(page: Page): Promise<Facts> {
  return page.evaluate(() => {
    const S = (window as any).HYT_ROADMAP.state;
    const cv = document.getElementById('hyt-graph')!.getBoundingClientRect();
    const node = document.querySelector('#hyt-graph .hyt-cnode[data-id]') as HTMLElement;
    const r = node.getBoundingClientRect();
    const id = node.getAttribute('data-id') || '';
    const p = S.pos[id];
    const level = document.getElementById('hyt-zoom-level');
    return {
      k: S.view.k,
      view: { x: S.view.x, y: S.view.y },
      pos: p ? { x: p.x, y: p.y } : null,
      card: { left: r.left, top: r.top, w: r.width, h: r.height },
      canvas: { left: cv.left, top: cv.top, w: cv.width, h: cv.height },
      zoom: level ? (level.textContent || '') : '',
    };
  });
}

/* drag the box by its top-left corner, which is where a person takes hold of it, and let go at
   an absolute page point */
async function dragTo(page: Page, target: { x: number; y: number }, grab = { dx: 30, dy: 12 }) {
  const box = (await page.locator(BOX).first().boundingBox())!;
  const from = { x: box.x + grab.dx, y: box.y + grab.dy };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(target.x, target.y, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  return { grab, from, box };
}

/* where the box sits inside the canvas: the page scrolls on a reload, so the box's page
   position is not comparable across one, and its position in the canvas is */
const inCanvas = (f: Facts) => ({
  left: Math.round(f.card.left - f.canvas.left),
  top: Math.round(f.card.top - f.canvas.top),
});

async function open(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto('/pages/roadmap.html?track=' + encodeURIComponent(TRACK));
  await expect(page.locator(BOX).first()).toBeVisible({ timeout: 45000 });
  await page.waitForTimeout(900);
  /* the canvas sits below the header on a phone: a drag measured against a card that is off
     screen produces no movement at all, which reads as a coordinate bug and is not one */
  await page.locator('#hyt-graph').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
}

test('at desktop width a box dropped at a point is drawn at that point, and is there after a reload', async ({ page }) => {
  await seedOneBox(page);
  await open(page, 1440, 900);

  const before = await facts(page);
  expect(before.k).toBe(1);
  expect(before.zoom).toBe('Plan 100%');

  const cv = before.canvas;
  const target = { x: Math.round(cv.left + cv.w * 0.45), y: Math.round(cv.top + 160) };
  const { grab, from } = await dragTo(page, target);
  const after = await facts(page);

  /* the box followed the pointer exactly: no offset to explain, and no pan either, since a box
     dropped in the middle of a desktop canvas needs nothing moved to be visible */
  expect(Math.abs((after.card.left - before.card.left) - (target.x - from.x))).toBeLessThanOrEqual(1);
  expect(Math.abs((after.card.top - before.card.top) - (target.y - from.y))).toBeLessThanOrEqual(1);
  expect(after.view).toEqual(before.view);
  /* and the pointer's travel was converted at the scale in force: stated as a delta because the
     box's stored position and the pixels it occupies differ by the canvas's own inset, which is
     a constant and would otherwise look like a coordinate error */
  expect(Math.abs((after.pos!.x - before.pos!.x) - (target.x - from.x) / before.k)).toBeLessThanOrEqual(1);
  expect(Math.abs((after.pos!.y - before.pos!.y) - (target.y - from.y) / before.k)).toBeLessThanOrEqual(1);
  // and the scale it was placed at is the scale it kept
  expect(after.k).toBe(1);

  await page.reload();
  await expect(page.locator(BOX).first()).toBeVisible({ timeout: 45000 });
  await page.waitForTimeout(900);
  const reloaded = await facts(page);

  expect(reloaded.k).toBe(1);
  expect(reloaded.zoom).toBe('Plan 100%');
  expect(Math.abs(inCanvas(reloaded).left - inCanvas(after).left)).toBeLessThanOrEqual(1);
  expect(Math.abs(inCanvas(reloaded).top - inCanvas(after).top)).toBeLessThanOrEqual(1);
});

test('at 390 the drop keeps its scale, the box stays on the canvas, and a reload does not move it', async ({ page }) => {
  await seedOneBox(page);
  await open(page, 390, 844);

  const before = await facts(page);
  const kBefore = before.k;
  expect(kBefore).toBe(1);
  expect(before.zoom).toBe('Plan 100%');

  /* a point near the right edge: a box is wider than the canvas at this width, so this is the
     drop the old code answered by shrinking the whole canvas */
  const cv = before.canvas;
  const target = { x: Math.round(cv.left + cv.w - 40), y: Math.round(cv.top + 120) };
  const { from } = await dragTo(page, target);
  const after = await facts(page);

  // the drop was converted at the scale in force, not at some later one
  expect(Math.abs((after.pos!.x - before.pos!.x) - (target.x - from.x) / kBefore)).toBeLessThanOrEqual(1);
  expect(Math.abs((after.pos!.y - before.pos!.y) - (target.y - from.y) / kBefore)).toBeLessThanOrEqual(1);

  // the scale survived the drop, and the view moved instead
  expect(after.k).toBe(kBefore);
  expect(after.zoom).toBe('Plan 100%');
  expect(after.card.left).toBeGreaterThanOrEqual(after.canvas.left + 10);
  expect(after.card.left + after.card.w).toBeLessThanOrEqual(after.canvas.left + after.canvas.w - 10);

  await page.reload();
  await expect(page.locator(BOX).first()).toBeVisible({ timeout: 45000 });
  await page.waitForTimeout(900);
  const reloaded = await facts(page);

  expect(reloaded.k).toBe(kBefore);
  expect(reloaded.zoom).toBe('Plan 100%');
  expect(Math.abs(inCanvas(reloaded).left - inCanvas(after).left)).toBeLessThanOrEqual(1);
  expect(Math.abs(inCanvas(reloaded).top - inCanvas(after).top)).toBeLessThanOrEqual(1);
});

test('each canvas names the scale it is showing', async ({ page }) => {
  await seedOneBox(page);
  await open(page, 1440, 900);

  const plan = page.locator('#hyt-zoom-level');
  await expect(plan).toHaveText(/^Plan \d+%$/);

  await page.locator('#hyt-tab-map').click();
  const map = page.locator('#hyt-map-zoom-level');
  await expect(map).toHaveText(/^Map \d+%$/);
});

/* The view tests all need a box on the plan. A plain load has none now - no track chosen, so no
   boxes - and that state is asserted here once, on its own, before any of them put a track on. */
test('with no track chosen the canvas draws the empty plan and has no box to place', async ({ page }) => {
  await page.goto('/pages/roadmap.html');
  const track = page.locator('#hyt-rm-track');
  await expect(track).toBeVisible();
  await expect(track.locator('option:checked')).toHaveText('Choose a track');
  await expect.poll(async () => page.locator(BOX).count(), { timeout: 30000 }).toBe(0);
  /* the empty plan offers the one thing to do instead of naming the emptiness */
  await expect(page.locator('#hyt-graph')).toContainText('Add your first box');
});

test('draw a canvas note at the dragged size; click still adds a standard note', async ({ page }) => {
  await seedOneBox(page);
  await open(page, 1280, 720);
  await page.locator('#hyt-full').click();
  const cv = page.locator('#hyt-cv');
  const draw = page.getByRole('button', { name: 'Draw note', exact: true });
  const canvas = (await cv.boundingBox())!;
  const right = Math.round(canvas.x + 410), bottom = Math.round(canvas.y + 350);
  const left = right - 300, top = bottom - 170;

  await draw.click();
  await expect(draw).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.move(right, bottom);
  await page.mouse.down();
  await page.mouse.move(left, top, { steps: 8 });
  await expect(cv.locator('.hyt-note-outline')).toBeVisible();
  await expect(cv.locator('.hyt-note')).toHaveCount(0);
  await page.mouse.up();
  await expect(draw).toHaveAttribute('aria-pressed', 'false');
  await expect(cv.locator('.hyt-note-outline')).toHaveCount(0);
  const note = cv.locator('.hyt-note').first();
  const rect = (await note.boundingBox())!;
  expect(Math.abs(rect.x - left)).toBeLessThanOrEqual(1);
  expect(Math.abs(rect.y - top)).toBeLessThanOrEqual(1);
  expect(rect.width).toBe(300);
  expect(rect.height).toBe(170);
  const editor = note.getByRole('textbox', { name: 'Note text' });
  await expect(editor).toBeFocused();
  const url = 'https://www.youtube.com/watch?v=example';
  await editor.fill('Watch before the next step: ' + url);
  await editor.press('Escape');
  await expect(page.locator('#hyt-plan-panel')).toHaveClass(/is-full/);
  await expect(note.getByRole('link')).toHaveAttribute('href', url);
  await expect(note.getByRole('link')).toHaveCount(1);
  if (process.env.HYT_ROADMAP_SCREENSHOTS) await page.screenshot({ path: '/downloads/roadmap-note-drawn.png' });

  await draw.click();
  await page.keyboard.press('Escape');
  await expect(draw).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#hyt-plan-panel')).toHaveClass(/is-full/);
  await page.getByRole('button', { name: 'Add a note to the canvas', exact: true }).click();
  await expect(cv.locator('.hyt-note')).toHaveCount(2);
  const standard = (await cv.locator('.hyt-note').last().boundingBox())!;
  expect([standard.width, standard.height]).toEqual([280, 160]);
  await page.reload();
  await expect(cv.locator('.hyt-note')).toHaveCount(2);
  await expect(cv.locator('.hyt-note').first().getByRole('link')).toHaveAttribute('href', url);
});

test('the roadmap pencil edits this card, without changing its course links', async ({ page }) => {
  await seedOneBox(page);
  await open(page, 1280, 720);
  await page.locator('#hyt-full').click();
  const card = page.locator(BOX).first();
  await card.locator('.hyt-node-title').click();
  const courses = card.locator('.hyt-node-courses a');
  await expect(courses.first()).toHaveAttribute('href', /details\.html\?id=/);
  const beforeLinks = await courses.evaluateAll(links => links.map(a => a.getAttribute('href')));
  await card.getByRole('button', { name: /^Edit roadmap card:/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit roadmap card' });
  await expect(dialog.getByText(/your roadmap only/)).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Card title' }).fill('Python for my project');
  await dialog.getByRole('textbox', { name: 'Card description' }).fill('Practise with a small data set first.');
  await dialog.getByRole('textbox', { name: 'Note', exact: true }).fill('Revisit the examples on Friday.');
  if (process.env.HYT_ROADMAP_SCREENSHOTS) await page.screenshot({ path: '/downloads/roadmap-card-editor.png' });
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card.locator('.hyt-node-title')).toHaveText('Python for my project');
  await expect(card.locator('.hyt-node-blurb')).toHaveText('Practise with a small data set first.');
  await expect(card.locator('.hyt-node-note')).toHaveText('Revisit the examples on Friday.');
  expect(await courses.evaluateAll(links => links.map(a => a.getAttribute('href')))).toEqual(beforeLinks);
  if (process.env.HYT_ROADMAP_SCREENSHOTS) await page.screenshot({ path: '/downloads/roadmap-card-edited.png' });
  await page.reload();
  await expect(card.locator('.hyt-node-title')).toHaveText('Python for my project');
  await expect(card.locator('.hyt-node-note')).toHaveText('Revisit the examples on Friday.');
});
