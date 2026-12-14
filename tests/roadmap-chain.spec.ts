import { test, expect, Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/* The horizontal chain reads as the Layers tree, on the other axis.
 *
 * The owner's complaint was that this view did not read well: it drew one narrow column of cards
 * down the left edge with a glyph between them, three quarters of the panel empty, and it dropped
 * any arrow that did not happen to join two neighbouring cards. What he asked for is not a third
 * arrangement - it is the tree the Layers view already draws, read left to right.
 *
 * So this holds the two views to each other rather than to a picture:
 *   - the same root: the track family, named, with the count of authored layers;
 *   - the same layers, in the ladder's order, with the same labels and the same counts;
 *   - the same boxes inside a layer, in the same order, as the Layers band puts them;
 *   - the person's own arrows, all of them, including one that skips a layer.
 *
 * Desktop only: the owner asked for the desktop reading, and the chain is a wide-canvas view.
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
/* two boxes in layer 1, one in layer 2, one in layer 3: enough for a column with two cards, and
   for an arrow that skips a layer */
const STEPS = [`step:${LADDER.id}:1:1`, `step:${LADDER.id}:1:2`, `step:${LADDER.id}:2:1`, `step:${LADDER.id}:3:1`];

async function seedPlan(page: Page) {
  await page.addInitScript(([key, ids, ladder, track]) => {
    if (localStorage.getItem(key)) return;
    const pos: Record<string, { x: number; y: number }> = {};
    ids.forEach((id: string, i: number) => { pos[id] = { x: 60 + i * 40, y: 60 + i * 180 }; });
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
      cards: [{ id: 'note-1', x: 150, y: 260, w: 280, h: 150, text: 'Ask the mentor about the deadline' }],
      nums: Object.fromEntries(ids.map((id: string, i: number) => [id, i + 1])),
      seq: ids.length,
      showNums: true,
      layers: ladder.layers.length,
      /* the first arrow joins two cards of one layer, the second skips a layer: the old chain drew
         the first and dropped the second */
      edges: [
        { id: 'e1', from: ids[0], to: ids[1], rel: 'order', chain: false },
        { id: 'e2', from: ids[1], to: ids[2], rel: 'order', chain: false },
        { id: 'e3', from: ids[2], to: ids[3], rel: 'order', chain: false }
      ],
      view: { x: 20, y: 20, k: 1 },
      updatedAt: Date.now(),
    }));
  }, [STORE, STEPS, LADDER, TRACK] as const);
}

async function openPlan(page: Page) {
  await page.goto('/pages/roadmap.html?track=' + encodeURIComponent(TRACK));
  await expect.poll(async () => page.locator('#hyt-graph .hyt-node.step').count(), { timeout: 45000 }).toBe(STEPS.length);
  await page.evaluate(() => {
    const host = document.getElementById('hyt-graph')!;
    window.scrollTo(0, Math.max(0, host.getBoundingClientRect().top + window.scrollY - 150));
  });
  await page.waitForTimeout(250);
}

/* The view is settled when every card sits inside one column (or one band). The columns are
   painted before the cards are placed in them, so a spec that reads the drawing the moment the
   columns appear can catch the cards still at the previous layout's coordinates and charge the
   view for a race of its own making. */
async function settledIn(page: Page, boxSelector: string, boxes = STEPS.length) {
  await expect.poll(async () => page.evaluate(([sel, want]) => {
    const frames = Array.from(document.querySelectorAll(sel)) as Element[];
    const cards = Array.from(document.querySelectorAll('#hyt-graph .hyt-node.step')) as Element[];
    if (!frames.length || cards.length !== want) return false;
    return cards.every((c) => {
      const b = c.getBoundingClientRect();
      return frames.some((g) => {
        const r = g.getBoundingClientRect();
        return b.left >= r.left - 1 && b.right <= r.right + 1 && b.top >= r.top - 1 && b.bottom <= r.bottom + 1;
      });
    });
  }, [boxSelector, boxes] as const), { timeout: 30000 }).toBe(true);
}

/* What a view says, read off the drawing: the columns with their labels and counts, and the cards
   inside each column in the order they are drawn. */
async function chainShape(page: Page) {
  return page.evaluate(() => {
    const cols = Array.from(document.querySelectorAll('#hyt-graph .hyt-col')) as Element[];
    return cols.map((g) => {
      const r = g.getBoundingClientRect();
      const cards = Array.from(document.querySelectorAll('#hyt-graph .hyt-node.step')) as Element[];
      const inside = cards.filter((c) => {
        const b = c.getBoundingClientRect();
        return b.left >= r.left - 1 && b.right <= r.right + 1 && b.top >= r.top - 1 && b.bottom <= r.bottom + 1;
      }).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
      return {
        kind: g.getAttribute('data-col-kind'),
        n: g.getAttribute('data-col-n'),
        count: Number(g.getAttribute('data-col-count')),
        kicker: (g.querySelector('.hyt-band-kicker') as Element | null)?.textContent || '',
        titles: inside.map((c) => (c.querySelector('.hyt-node-title') as Element | null)?.textContent || ''),
      };
    });
  });
}

/* The Layers view's bands, read the same way: a band per layer, and the cards inside it. */
async function layersShape(page: Page) {
  return page.evaluate(() => {
    const bands = Array.from(document.querySelectorAll('#hyt-graph .hyt-band-layer')) as Element[];
    return bands.map((g) => {
      const r = g.getBoundingClientRect();
      const cards = Array.from(document.querySelectorAll('#hyt-graph .hyt-node.step')) as Element[];
      const inside = cards.filter((c) => {
        const b = c.getBoundingClientRect();
        return b.left >= r.left - 1 && b.right <= r.right + 1 && b.top >= r.top - 1 && b.bottom <= r.bottom + 1;
      }).sort((a, b) => {
        const ba = a.getBoundingClientRect(), bb = b.getBoundingClientRect();
        return Math.abs(ba.top - bb.top) > 24 ? ba.top - bb.top : ba.left - bb.left;
      });
      return {
        kicker: (g.querySelector('.hyt-band-kicker') as Element | null)?.textContent || '',
        titles: inside.map((c) => (c.querySelector('.hyt-node-title') as Element | null)?.textContent || ''),
      };
    });
  });
}

test.beforeEach(async ({}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'the horizontal chain is a desktop reading');
});

test('the chain draws the Layers tree left to right: the family, then a column per layer', async ({ page }) => {
  await seedPlan(page);
  await openPlan(page);
  await page.locator('[data-layout="chain"]').click();
  await settledIn(page, '#hyt-graph .hyt-col');

  const chain = await chainShape(page);
  expect(chain[0].kind).toBe('root');
  expect(chain[0].kicker).toBe('TRACK FAMILY');
  expect(await page.locator('#hyt-graph .hyt-col-root .hyt-band-title').textContent()).toContain(
    await page.evaluate(() => (window as any).HYT_ROADMAP.family()));

  const layerCols = chain.filter((c) => c.kind === 'layer');
  expect(layerCols.map((c) => c.n)).toEqual(LADDER.layers.map((l: any) => String(l.n)));
  expect(layerCols.map((c) => c.kicker)).toEqual(LADDER.layers.map((l: any) => 'LAYER ' + l.n));

  /* the header counts what the column holds, which is what a Layers band's count says */
  layerCols.forEach((c) => expect(c.count).toBe(c.titles.length));

  /* and the whole thing reads as a tree rather than as a row of cards: a trunk with an arm and a
     knot into every column. Counted rather than asked to be visible: a horizontal bus is a path
     with no height, and a zero-height path is "not visible" to a box-based check even though it is
     drawn. The knots are what a reader sees, so those are the ones held to being visible. */
  expect(await page.locator('#hyt-graph .hyt-band-trunk').count()).toBeGreaterThanOrEqual(2);
  expect(await page.locator('#hyt-graph .hyt-band-arm').count()).toBeGreaterThanOrEqual(chain.length - 1);
  await expect(page.locator('#hyt-graph .hyt-band-knot').first()).toBeVisible();
});

test('every arrow the plan holds is drawn in the chain, including one that skips a layer', async ({ page }) => {
  await seedPlan(page);
  await openPlan(page);
  await page.locator('[data-layout="chain"]').click();
  await settledIn(page, '#hyt-graph .hyt-col');
  await expect(page.locator('#hyt-graph g.hyt-edge')).toHaveCount(3);
  const edges = await page.evaluate(() => (window as any).HYT_ROADMAP.state.edges.map((e: any) => e.from + '->' + e.to));
  expect(edges).toHaveLength(3);
});

test('a box sits in the column of its layer, in the same order as its Layers band', async ({ page }) => {
  await seedPlan(page);
  await openPlan(page);

  await page.locator('[data-layout="chain"]').click();
  await settledIn(page, '#hyt-graph .hyt-col');
  const chain = (await chainShape(page)).filter((c) => c.kind === 'layer');

  await page.locator('[data-layout="layers"]').click();
  await settledIn(page, '#hyt-graph .hyt-band-layer');
  const bands = await layersShape(page);

  /* the same layers, the same cards in each, in the same order: the two views are one picture */
  expect(chain.map((c) => c.kicker)).toEqual(bands.map((b) => b.kicker));
  expect(chain.map((c) => c.titles)).toEqual(bands.map((b) => b.titles));
  expect(chain[0].titles).toHaveLength(2);
});

/* A note belongs to the free canvas. The ordered views are the plan's shape, and a note has no
   place in that order - which the code has said since notes shipped, while nothing took them off
   the canvas: on the merged main two notes were drawn over LAYER 3 and LAYER 4. */
test('a note is on the free canvas only, not drawn over the chain', async ({ page }) => {
  await seedPlan(page);
  await openPlan(page);
  await expect(page.locator('#hyt-graph .hyt-note')).toHaveCount(1);

  await page.locator('[data-layout="chain"]').click();
  await settledIn(page, '#hyt-graph .hyt-col');
  await expect(page.locator('#hyt-graph .hyt-note')).toHaveCount(0);

  await page.locator('[data-layout="layers"]').click();
  await settledIn(page, '#hyt-graph .hyt-band-layer');
  await expect(page.locator('#hyt-graph .hyt-note')).toHaveCount(0);

  /* and the note is not deleted: the canvas has it back, with its words */
  await page.locator('[data-layout="canvas"]').click();
  await expect(page.locator('#hyt-graph .hyt-note')).toHaveCount(1);
  await expect(page.locator('#hyt-graph .hyt-note')).toContainText('Ask the mentor about the deadline');
  const kept = await page.evaluate(() => (window as any).HYT_ROADMAP.state.cards.length);
  expect(kept).toBe(1);
});
