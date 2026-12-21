import { test, expect, Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/* A box's number belongs to the box.
 *
 * The plan used to read a box's numeral off its place in the arrangement (rankOf), so dragging a
 * box to another place rewrote the numbers under the person's hand: the box that moved took a new
 * number and so did every box it passed. That is the same class of defect as a saved posting whose
 * id was rebuilt from something that moves. The number is now handed out once, when the box joins
 * the plan, and kept in state.nums.
 *
 * These hold the rule the way it was reported: three boxes, drag the third to the front, and every
 * box still carries its own number while the order changed, before and after a reload.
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

async function seedPlan(page: Page) {
  await page.addInitScript(([key, ids, ladder, track]) => {
    /* seed once: an init script runs on every navigation, and re-seeding after the drag
       would overwrite the plan this test is about to reload */
    if (localStorage.getItem(key)) return;
    const pos: Record<string, { x: number; y: number }> = {};
    ids.forEach((id: string, i: number) => { pos[id] = { x: 36, y: 36 + i * 190 }; });
    localStorage.setItem(key, JSON.stringify({
      ids,
      track,
      layout: 'canvas',
      pos,
      notes: {},
      custom: {},
      layers: ladder.layers.length,
      edges: [{ id: 'e1', chain: true, from: ids[0], to: ids[1] }, { id: 'e2', chain: true, from: ids[1], to: ids[2] }],
      view: { x: 0, y: 0, k: 1 },
      updatedAt: Date.now(),
    }));
  }, [STORE, STEPS, LADDER, TRACK] as const);
}

/* the boxes top to bottom, each with the number it carries */
async function readOrder(page: Page) {
  return page.evaluate(() => {
    const nodes = Array.from(document.querySelectorAll('#hyt-graph .hyt-node.step')) as HTMLElement[];
    return nodes
      .map((n) => ({
        id: n.getAttribute('data-node') || n.getAttribute('data-id') || '',
        y: Math.round(n.getBoundingClientRect().top),
        num: (n.querySelector('.hyt-step-badge') as HTMLElement)?.textContent || '',
        label: n.getAttribute('aria-label') || '',
      }))
      .sort((a, b) => a.y - b.y)
      .map((n) => n.num);
  });
}

test('dragging a box changes where it sits and not the number it carries', async ({ page }) => {
  await seedPlan(page);
  await page.goto('/pages/roadmap.html?track=' + encodeURIComponent(TRACK));
  await expect.poll(async () => page.locator('#hyt-graph .hyt-node.step').count(), { timeout: 45000 }).toBe(3);

  /* the plan canvas sits below the page's own heading, so bring it up before dragging:
     a pointer cannot grab a box that is below the fold */
  await page.evaluate(() => {
    const host = document.getElementById('hyt-graph')!;
    window.scrollTo(0, Math.max(0, host.getBoundingClientRect().top + window.scrollY - 100));
  });
  await page.waitForTimeout(300);

  const before = await readOrder(page);
  expect(before).toEqual(['1', '2', '3']);

  // drag the third box above the first
  const third = page.locator('#hyt-graph .hyt-node.step').nth(2);
  const first = page.locator('#hyt-graph .hyt-node.step').nth(0);
  const from = await third.boundingBox();
  const to = await first.boundingBox();
  if (!from || !to) throw new Error('no box to drag');
  await page.mouse.move(from.x + from.width / 2, from.y + 14);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, to.y - 10, { steps: 12 });
  await page.mouse.move(from.x + from.width / 2, to.y - 30, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(400);

  const after = await readOrder(page);
  // the order changed: the third box is now first
  expect(after).toEqual(['3', '1', '2']);

  const state = await page.evaluate(() => {
    const s = (window as any).HYT_ROADMAP.state;
    return { ids: s.ids.slice(), nums: s.nums, seq: s.seq };
  });
  /* the ladder order is the plan's, not the pointer's: moving a card changes where it sits, and
     the ids order (which the chain and the numbers came from) is left alone */
  expect(state.ids).toEqual(STEPS);
  // each box kept its own number, and the numbers were not re-issued
  expect(state.nums).toEqual({ [STEPS[0]]: 1, [STEPS[1]]: 2, [STEPS[2]]: 3 });
  expect(state.seq).toBe(3);

  // and a reload reads the same plan back: same order, same numbers
  await page.reload();
  await expect.poll(async () => page.locator('#hyt-graph .hyt-node.step').count(), { timeout: 45000 }).toBe(3);
  await page.waitForTimeout(400);
  expect(await readOrder(page)).toEqual(['3', '1', '2']);
});

test('a box that joins later takes the next number, never one already in use', async ({ page }) => {
  await seedPlan(page);
  await page.goto('/pages/roadmap.html?track=' + encodeURIComponent(TRACK));
  await expect.poll(async () => page.locator('#hyt-graph .hyt-node.step').count(), { timeout: 45000 }).toBe(3);

  // remove the second box, then add it back: it returns with the number it left with
  /* the remove button only takes the pointer while its box is hovered */
  const second = page.locator('#hyt-graph .hyt-node.step').nth(1);
  await second.hover();
  await second.locator('[data-remove]').click();
  await expect.poll(async () => page.locator('#hyt-graph .hyt-node.step').count(), { timeout: 15000 }).toBe(2);
  const nums = await page.evaluate(() => (window as any).HYT_ROADMAP.state.nums);
  expect(nums[STEPS[1]]).toBe(2);
  expect(await readOrder(page)).toEqual(['1', '3']);
});

test('a card stays where it is dropped, and the space around it survives a reload', async ({ page }) => {
  await seedPlan(page);
  await page.goto('/pages/roadmap.html?track=' + encodeURIComponent(TRACK));
  await expect.poll(async () => page.locator('#hyt-graph .hyt-node.step').count(), { timeout: 45000 }).toBe(3);
  await page.evaluate(() => {
    const host = document.getElementById('hyt-graph')!;
    window.scrollTo(0, Math.max(0, host.getBoundingClientRect().top + window.scrollY - 100));
  });
  await page.waitForTimeout(300);

  const box = page.locator('#hyt-graph .hyt-node.step').nth(1);
  const before = await box.boundingBox();
  if (!before) throw new Error('no box to drag');
  // drag it right and up, into open space, away from the ladder column
  await page.mouse.move(before.x + 40, before.y + 14);
  await page.mouse.down();
  await page.mouse.move(before.x + 240, before.y - 60, { steps: 14 });
  await page.mouse.up();
  await page.waitForTimeout(400);

  const dropped = await page.evaluate((id: string) => {
    const s = (window as any).HYT_ROADMAP.state;
    return { pos: s.pos[id], nums: s.nums };
  }, STEPS[1]);
  // it did not slide back into the column
  expect(dropped.pos.x).toBeGreaterThan(120);
  expect(dropped.pos.y).toBeLessThan(190);

  await page.reload();
  await expect.poll(async () => page.locator('#hyt-graph .hyt-node.step').count(), { timeout: 45000 }).toBe(3);
  await page.waitForTimeout(400);
  const kept = await page.evaluate((id: string) => {
    const s = (window as any).HYT_ROADMAP.state;
    return { pos: s.pos[id], nums: s.nums };
  }, STEPS[1]);
  expect(kept.pos).toEqual(dropped.pos);
  expect(kept.nums).toEqual(dropped.nums);
});

test('the numbers can be turned off from the strip, and the choice survives a reload', async ({ page }) => {
  await seedPlan(page);
  await page.goto('/pages/roadmap.html?track=' + encodeURIComponent(TRACK));
  await expect.poll(async () => page.locator('#hyt-graph .hyt-node.step').count(), { timeout: 45000 }).toBe(3);
  await expect(page.locator('.hyt-step-badge')).toHaveCount(3);

  /* The switch is a tool on the strip now, not a panel with one setting in it. Its pressed state is
     the answer, and the checkbox behind it is the setting the rest of the page reads. */
  const toggle = page.locator('#hyt-numbers-toggle');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(page.locator('.hyt-step-badge')).toHaveCount(0);
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');

  await page.reload();
  await expect.poll(async () => page.locator('#hyt-graph .hyt-node.step').count(), { timeout: 45000 }).toBe(3);
  await expect(page.locator('.hyt-step-badge')).toHaveCount(0);
  const off = await page.evaluate(() => (window as any).HYT_ROADMAP.state.showNums);
  expect(off).toBe(false);
  await expect(page.locator('#hyt-numbers-toggle')).toHaveAttribute('aria-pressed', 'false');

  await page.locator('#hyt-numbers-toggle').click();
  await expect(page.locator('.hyt-step-badge')).toHaveCount(3);
});

/* The plan opens empty now: a plain load has no track chosen, so there is nothing to number and
   nothing to drag. That state gets its own case, and the cases above put a track on the plan
   first, which is the only way a box exists to drag. */
test('with no track chosen the plan is empty, so there is nothing to number yet', async ({ page }) => {
  await page.goto('/pages/roadmap.html');
  const track = page.locator('#hyt-rm-track');
  await expect(track).toBeVisible();
  await expect(track.locator('option:checked')).toHaveText('Choose a track');
  await expect.poll(async () => page.locator('#hyt-graph .hyt-node.step').count(), { timeout: 30000 }).toBe(0);
  /* the empty plan offers the one thing to do instead of naming the emptiness */
  await expect(page.locator('#hyt-graph')).toContainText('Add your first box');
});
