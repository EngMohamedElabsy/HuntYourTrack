import { test, expect, Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/* The tidy press: one control that organises what the person arranged, and keeps every arrow.
 *
 * What it must do, in the owner's words and in the test that follows:
 *   - "if box A is linked to box B, the tidy rearranges positions only": every arrow still points
 *     at the same two boxes afterwards, and none is added or lost;
 *   - it moves boxes and nothing else: the plan's ids, its numbers, its words and its done marks
 *     are the same objects before and after;
 *   - one press of the page's own undo takes the whole tidy back;
 *   - a note on the canvas is arranged too, instead of being left under the tidied boxes (it was
 *     left where it was and ended up across two cards, hiding their titles).
 *
 * Desktop only: the tidy is a canvas control beside Fit, and the canvas is the desktop surface.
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
const STEPS = [`step:${LADDER.id}:1:1`, `step:${LADDER.id}:1:2`, `step:${LADDER.id}:2:1`, `step:${LADDER.id}:3:1`];
const NOTE = { id: 'note-tidy', x: 150, y: 260, w: 280, h: 150, text: 'Ask the mentor about the capstone deadline' };

async function seedPlan(page: Page, opts: { ids?: string[]; notes?: { id: string; x: number; y: number; w: number; h: number; text: string }[] } = {}) {
  const ids = opts.ids || STEPS;
  const notes = opts.notes || [NOTE];
  await page.addInitScript(([key, ids, ladder, track, notes]) => {
    if (localStorage.getItem(key)) return;
    /* a plan arranged by hand, in the diagonal mess a person leaves behind: the boxes are out of
       the order the arrows run in, so a tidy has something to do and an arrow that skips a layer
       has somewhere to cross */
    const pos: Record<string, { x: number; y: number }> = {};
    ids.forEach((id: string, i: number) => { pos[id] = { x: 60 + (i * 173) % 420, y: 60 + i * 150 }; });
    localStorage.setItem(key, JSON.stringify({
      ids,
      track,
      layout: 'canvas',
      pos,
      notes: {},
      custom: {},
      done: {},
      placed: {},
      cardText: {},
      cards: notes,
      nums: Object.fromEntries(ids.map((id: string, i: number) => [id, i + 1])),
      seq: ids.length,
      showNums: true,
      layers: ladder.layers.length,
      edges: [
        { id: 'e1', from: ids[0], to: ids[1], rel: 'order', chain: false },
        { id: 'e2', from: ids[1], to: ids[2], rel: 'order', chain: false },
        { id: 'e3', from: ids[0], to: ids[3], rel: '', chain: false }
      ],
      view: { x: 20, y: 20, k: 1 },
      updatedAt: Date.now(),
    }));
  }, [STORE, ids, LADDER, TRACK, notes] as const);
}

async function openPlan(page: Page, count = STEPS.length) {
  await page.goto('/pages/roadmap.html?track=' + encodeURIComponent(TRACK));
  await expect.poll(async () => page.locator('#hyt-graph .hyt-node.step').count(), { timeout: 45000 }).toBe(count);
  await page.evaluate(() => {
    const host = document.getElementById('hyt-graph')!;
    window.scrollTo(0, Math.max(0, host.getBoundingClientRect().top + window.scrollY - 150));
  });
  await page.waitForTimeout(250);
}

type Plan = {
  ids: string[];
  pos: Record<string, { x: number; y: number }>;
  edges: { from: string; to: string; rel: string }[];
  nums: Record<string, number>;
  done: Record<string, unknown>;
  cards: { id: string; x: number; y: number; w: number; h: number; text: string }[];
};

const readPlan = (page: Page): Promise<Plan> => page.evaluate(() => {
  const s = (window as any).HYT_ROADMAP.state;
  return {
    ids: s.ids.slice(),
    pos: JSON.parse(JSON.stringify(s.pos)),
    edges: s.edges.map((e: any) => ({ from: e.from, to: e.to, rel: e.rel })),
    nums: { ...s.nums },
    done: { ...s.done },
    cards: JSON.parse(JSON.stringify(s.cards || [])),
  };
});

/* where the boxes and the notes actually are on the canvas, in world units */
const geometry = (page: Page) => page.evaluate(() => {
  const s = (window as any).HYT_ROADMAP.state;
  const boxes = Object.keys(s.pos).map((id) => {
    const el = document.querySelector(`#hyt-graph .hyt-cnode[data-id="${id}"]`) as HTMLElement | null;
    const r = el ? el.getBoundingClientRect() : null;
    return { id, x: s.pos[id].x, y: s.pos[id].y, w: r ? r.width : 0, h: r ? r.height : 0 };
  });
  const notes = (s.cards || []).map((n: any) => ({ id: n.id, x: n.x, y: n.y, w: n.w, h: n.h }));
  return { boxes, notes };
});

const overlaps = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test.beforeEach(async ({}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'the tidy is a canvas control');
});

test('a tidy with links leaves every link intact and only moves boxes', async ({ page }) => {
  await seedPlan(page);
  await openPlan(page);
  const before = await readPlan(page);
  expect(before.edges).toHaveLength(3);

  await page.locator('#hyt-tidy').click();
  await expect(page.locator('#hyt-rm-status')).toContainText('Every arrow kept');
  const after = await readPlan(page);

  /* every arrow still joins the same two boxes, in the same direction, and none was added */
  expect(after.edges).toEqual(before.edges);
  await expect(page.locator('#hyt-graph g.hyt-edge')).toHaveCount(before.edges.length);

  /* the plan itself is the same plan: same boxes, same numbers, same words */
  expect(after.ids).toEqual(before.ids);
  expect(after.nums).toEqual(before.nums);
  expect(after.done).toEqual(before.done);

  /* and the boxes moved: every one of them is somewhere else, and no two of them touch */
  const moved = before.ids.filter((id) => after.pos[id].x !== before.pos[id].x || after.pos[id].y !== before.pos[id].y);
  expect(moved.length).toBe(before.ids.length);
  const g = await geometry(page);
  for (let i = 0; i < g.boxes.length; i++) {
    for (let j = i + 1; j < g.boxes.length; j++) {
      expect(overlaps(g.boxes[i], g.boxes[j])).toBe(false);
    }
  }
});

test('one press of undo takes the whole tidy back', async ({ page }) => {
  await seedPlan(page);
  await openPlan(page);
  const before = await readPlan(page);

  await page.locator('#hyt-tidy').click();
  await expect(page.locator('#hyt-rm-status')).toContainText('Every arrow kept');
  expect((await readPlan(page)).pos).not.toEqual(before.pos);

  await page.keyboard.press('Control+z');
  const undone = await readPlan(page);
  expect(undone.pos).toEqual(before.pos);
  expect(undone.cards).toEqual(before.cards);
  expect(undone.edges).toEqual(before.edges);
  await expect(page.locator('#hyt-rm-status')).toContainText('Undone');
});

test('the note on the canvas is arranged with the boxes, not left under them', async ({ page }) => {
  await seedPlan(page);
  await openPlan(page);
  const before = await readPlan(page);
  expect(before.cards).toHaveLength(1);
  /* the note starts where the tidied column lands, which is the fault this holds shut */
  const g0 = await geometry(page);
  expect(g0.notes).toHaveLength(1);

  await page.locator('#hyt-tidy').click();
  await expect(page.locator('#hyt-rm-status')).toContainText('Your notes are beside the boxes');

  const after = await readPlan(page);
  /* the note kept its words and its size, and it is not on top of a box */
  expect(after.cards[0].text).toBe(before.cards[0].text);
  expect(after.cards[0].w).toBe(before.cards[0].w);
  expect(after.cards[0].h).toBe(before.cards[0].h);
  const g = await geometry(page);
  g.notes.forEach((n) => g.boxes.forEach((b) => expect(overlaps(n, b)).toBe(false)));

  /* and the note is still on the canvas the person is looking at */
  const onScreen = await page.evaluate(() => {
    const cv = document.getElementById('hyt-cv')!.getBoundingClientRect();
    const note = document.querySelector('#hyt-graph .hyt-note')!.getBoundingClientRect();
    return note.left >= cv.left - 1 && note.right <= cv.right + 1 && note.top >= cv.top - 1 && note.bottom <= cv.bottom + 1;
  });
  expect(onScreen).toBe(true);
});

/* The owner's own case: several boxes, and more than one note. At 1280 the boxes take enough of
   the width that a note column beside them would be squeezed against the panel's right edge, so
   the tidy puts the notes in rows under the plan instead. Whatever it chooses, every note has to
   be inside the canvas the person is looking at and off the boxes, at the widths the canvas is
   drawn at. */
const WIDE = [
  `step:${LADDER.id}:1:1`, `step:${LADDER.id}:1:2`, `step:${LADDER.id}:2:1`,
  `step:${LADDER.id}:3:1`, `step:${LADDER.id}:4:1`, `step:${LADDER.id}:5:1`,
];
const THREE_NOTES = [0, 1, 2].map((i) => ({
  id: 'note-' + i, x: 120 + i * 60, y: 200 + i * 120, w: 280, h: 150,
  text: 'Note ' + i + ': ask the mentor about the deadline',
}));

for (const viewport of [{ width: 1280, height: 900 }, { width: 1440, height: 900 }]) {
  test('three notes and six boxes all land inside the canvas at ' + viewport.width, async ({ page }) => {
    await page.setViewportSize(viewport);
    await seedPlan(page, { ids: WIDE, notes: THREE_NOTES });
    await openPlan(page, WIDE.length);
    await page.locator('#hyt-tidy').click();
    await expect(page.locator('#hyt-rm-status')).toContainText('Every arrow kept');

    const state = await page.evaluate(() => {
      const s = (window as any).HYT_ROADMAP.state;
      const cv = document.getElementById('hyt-cv')!.getBoundingClientRect();
      const notes = Array.from(document.querySelectorAll('#hyt-graph .hyt-note')).map((el) => {
        const r = el.getBoundingClientRect();
        return { l: r.left, r: r.right, t: r.top, b: r.bottom };
      });
      const boxes = Object.keys(s.pos).map((id) => {
        const el = document.querySelector('.hyt-cnode[data-id="' + id + '"]') as HTMLElement | null;
        const r = el ? el.getBoundingClientRect() : null;
        return { x: s.pos[id].x, y: s.pos[id].y, w: r ? r.width : 0, h: r ? r.height : 0 };
      });
      return { cv: { l: cv.left, r: cv.right, t: cv.top, b: cv.bottom }, notes, cards: s.cards, boxes };
    });

    /* every note is on the canvas, not clipped by its edge, and none is on top of a box */
    expect(state.notes).toHaveLength(THREE_NOTES.length);
    state.notes.forEach((n) => {
      expect(n.l).toBeGreaterThanOrEqual(state.cv.l - 1);
      expect(n.r).toBeLessThanOrEqual(state.cv.r + 1);
      expect(n.t).toBeGreaterThanOrEqual(state.cv.t - 1);
      expect(n.b).toBeLessThanOrEqual(state.cv.b + 1);
    });
    state.cards.forEach((n: any) => state.boxes.forEach((b) => expect(overlaps(n, b)).toBe(false)));
    /* and the words are still there */
    expect(state.cards.map((n: any) => n.text)).toEqual(THREE_NOTES.map((n) => n.text));
  });
}
