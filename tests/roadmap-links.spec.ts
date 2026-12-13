import { test, expect, Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/* Joining two boxes is a control, not a gesture, and a line says only what the data backs.
 *
 * The plan could draw an arrow, but only by finding the dot on a box or knowing that C starts a
 * connection, and every arrow meant the same nothing: "Arrow from A to B". The Join row above the
 * canvas is always visible, offers the kinds of line the chosen pair can carry, and prints the
 * sentence the line will make before the line exists. The kinds are not invented: the order two
 * steps come in, and a skill both steps teach as the catalogue lists it. A pair the catalogue says
 * nothing about gets a plain line, drawn as a plain line.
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
const STEPS = LADDER.layers.slice(0, 5).map((l: any) => `step:${LADDER.id}:${l.n}`);

async function seedPlan(page: Page) {
  await page.addInitScript(([key, ids, ladder, track]) => {
    if (localStorage.getItem(key)) return;
    const pos: Record<string, { x: number; y: number }> = {};
    ids.forEach((id: string, i: number) => { pos[id] = { x: 36 + (i % 2) * 420, y: 36 + Math.floor(i / 2) * 200 }; });
    localStorage.setItem(key, JSON.stringify({
      ids, track, layout: 'canvas', pos, notes: {}, custom: {}, layers: ladder.layers.length,
      edges: [], view: { x: 0, y: 0, k: 1 }, updatedAt: Date.now(),
    }));
  }, [STORE, STEPS, LADDER, TRACK] as const);
}

async function openPlan(page: Page) {
  await seedPlan(page);
  /* The plan under test is a chosen track's plan, so the address names the track. A plain load
     with no track chosen is the empty state now, and that has its own case below. */
  await page.goto('/pages/roadmap.html?track=' + encodeURIComponent(TRACK));
  await expect.poll(async () => page.locator('#hyt-graph .hyt-node.step').count(), { timeout: 45000 }).toBe(STEPS.length);
  await expect(page.locator('#hyt-join-from option')).toHaveCount(STEPS.length);
}

function optionPairs(page: Page) {
  return page.evaluate((ids: string[]) => {
    const api = (window as any).HYT_ROADMAP;
    const out: any[] = [];
    for (const a of ids) for (const b of ids) if (a !== b) out.push({ a, b, kinds: api.relationsFor(a, b) });
    return out;
  }, STEPS);
}

test('a plain load with no track chosen opens the empty plan, and choosing one draws the ladder', async ({ page }) => {
  await page.goto('/pages/roadmap.html');
  const track = page.locator('#hyt-rm-track');
  await expect(track).toBeVisible();
  await expect(track.locator('option:checked')).toHaveText('Choose a track');
  await expect.poll(async () => page.locator('#hyt-graph .hyt-node.step').count(), { timeout: 30000 }).toBe(0);
  await expect(page.locator('#hyt-graph g.hyt-band')).toHaveCount(1);
  await expect(page.locator('#hyt-graph')).toContainText('Nothing here yet');

  /* and the ladder is still drawn for a track the person actually chooses: without this case the
     change above could quietly become "the roadmap never draws anything" */
  await track.selectOption(TRACK);
  await expect.poll(async () => page.locator('#hyt-graph .hyt-node.step').count(), { timeout: 45000 }).toBe(LADDER.layers.length);
});

test('a line says what the catalogue backs, and the row says the sentence before it is drawn', async ({ page }) => {
  await openPlan(page);

  // the pair that carries a shared skill, found from the data rather than hard-coded
  const pairs = await optionPairs(page);
  const withSkill = pairs.find((p: any) => p.kinds.some((k: any) => k.rel.indexOf('skill:') === 0));
  expect(withSkill, 'no two steps of this ladder share a skill, so this case cannot be shown').toBeTruthy();
  const skillKind = withSkill.kinds.find((k: any) => k.rel.indexOf('skill:') === 0);

  await page.locator('#hyt-join-from').selectOption(withSkill.a);
  await page.locator('#hyt-join-to').selectOption(withSkill.b);

  const labels = await page.evaluate(() => Array.from((document.getElementById('hyt-join-kind') as HTMLSelectElement).options).map((o) => ({ rel: o.value, label: o.textContent })));
  expect(labels.map((l) => l.rel)).toContain('order');
  expect(labels.map((l) => l.rel)).toContain(skillKind.rel);
  expect(labels[labels.length - 1].rel).toBe('');   // the plain line is offered last, never first

  await page.locator('#hyt-join-kind').selectOption(skillKind.rel);
  await expect(page.locator('#hyt-join-why')).toHaveText(skillKind.sentence);

  await page.locator('#hyt-join-add').click();
  await expect(page.locator('#hyt-rm-status')).toContainText(skillKind.sentence);

  const edge = await page.evaluate((rel: string) => {
    const s = (window as any).HYT_ROADMAP.state;
    return s.edges.filter((e: any) => e.rel === rel);
  }, skillKind.rel);
  expect(edge.length).toBe(1);

  // the arrow itself carries the sentence, not "Arrow from A to B"
  const hit = page.locator('.hyt-edge-hit').first();
  await expect(hit).toHaveAttribute('aria-label', new RegExp(skillKind.sentence.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

  // and it reads the same after a reload: the meaning is stored with the line
  await page.reload();
  await expect.poll(async () => page.locator('#hyt-graph .hyt-node.step').count(), { timeout: 45000 }).toBe(STEPS.length);
  const kept = await page.evaluate(() => (window as any).HYT_ROADMAP.state.edges.map((e: any) => e.rel));
  expect(kept).toContain(skillKind.rel);
});

test('a pair the catalogue says nothing about gets a plain line and nothing invented', async ({ page }) => {
  await openPlan(page);

  // a box of the person's own: no catalogue row behind it, so no claim can be made about it
  await page.locator('.hyt-own-summary').click();
  await page.locator('#hyt-own-label').fill('Learn Figma basics');
  await page.locator('#hyt-own-add').click();
  await expect.poll(async () => page.locator('#hyt-join-from option').count(), { timeout: 15000 }).toBe(STEPS.length + 1);

  const ownId = await page.evaluate(() => (window as any).HYT_ROADMAP.state.ids.filter((id: string) => id.indexOf('own-') === 0)[0]);
  await page.locator('#hyt-join-from').selectOption(STEPS[0]);
  await page.locator('#hyt-join-to').selectOption(ownId);

  const labels = await page.evaluate(() => Array.from((document.getElementById('hyt-join-kind') as HTMLSelectElement).options).map((o) => o.value));
  expect(labels).toEqual(['']);
  await expect(page.locator('#hyt-join-why')).toContainText('A plain line from');

  await page.locator('#hyt-join-add').click();
  const rels = await page.evaluate(() => (window as any).HYT_ROADMAP.state.edges.map((e: any) => e.rel));
  expect(rels).toEqual(['']);
});

test('several cards can point at one card, and each arrow lands in its own place', async ({ page }) => {
  /* three cards, two of them above the third: the fan-in he asked for */
  await page.addInitScript(([key, ids, ladder, track]) => {
    if (localStorage.getItem(key)) return;
    const pos: Record<string, { x: number; y: number }> = {};
    pos[ids[0]] = { x: 36, y: 36 };
    pos[ids[1]] = { x: 470, y: 36 };
    pos[ids[2]] = { x: 250, y: 300 };
    localStorage.setItem(key, JSON.stringify({
      ids, track, layout: 'canvas', pos, notes: {}, custom: {}, layers: ladder.layers.length,
      edges: [], view: { x: 0, y: 0, k: 1 }, updatedAt: Date.now(),
    }));
  }, [STORE, STEPS.slice(0, 3), LADDER, TRACK] as const);
  await page.goto('/pages/roadmap.html?track=' + encodeURIComponent(TRACK));
  await expect.poll(async () => page.locator('#hyt-graph .hyt-node.step').count(), { timeout: 45000 }).toBe(3);

  for (const from of [STEPS[0], STEPS[1]]) {
    await page.locator('#hyt-join-from').selectOption(from);
    await page.locator('#hyt-join-to').selectOption(STEPS[2]);
    await page.locator('#hyt-join-add').click();
  }

  const into = await page.evaluate((target: string) => {
    const s = (window as any).HYT_ROADMAP.state;
    return s.edges.filter((e: any) => e.to === target).length;
  }, STEPS[2]);
  expect(into).toBe(2);

  // the two arrows arrive at different points on the card, not on top of each other
  const ends = await page.evaluate((target: string) => {
    const s = (window as any).HYT_ROADMAP.state;
    const ids = s.edges.filter((e: any) => e.to === target).map((e: any) => e.id);
    return ids.map((id: string) => {
      const path = document.querySelector(`.hyt-edge[data-edge="${id}"] .hyt-edge-line`) as SVGPathElement | null;
      if (!path) return null;
      const d = path.getAttribute('d') || '';
      const nums = d.match(/-?\d+(\.\d+)?/g) || [];
      return { x: Number(nums[nums.length - 2]), y: Number(nums[nums.length - 1]) };
    });
  }, STEPS[2]);
  expect(ends.filter(Boolean).length).toBe(2);
  const [p1, p2] = ends as Array<{ x: number; y: number }>;
  expect(Math.hypot(p1.x - p2.x, p1.y - p2.y)).toBeGreaterThan(8);
});

test('nothing animates when motion is off', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('hyt_ui_prefs_v1', JSON.stringify({ reducedMotion: true }));
  });
  await openPlan(page);

  // a card joining the plan is placed, not animated
  await page.locator('.hyt-own-summary').click();
  await page.locator('#hyt-own-label').fill('Learn Figma basics');
  await page.locator('#hyt-own-add').click();
  await expect.poll(async () => page.locator('#hyt-join-from option').count(), { timeout: 15000 }).toBe(STEPS.length + 1);
  expect(await page.locator('.hyt-cnode.is-arriving').count()).toBe(0);

  // a new arrow is drawn at once, with no draw-in
  await page.locator('#hyt-join-from').selectOption(STEPS[0]);
  await page.locator('#hyt-join-to').selectOption(STEPS[1]);
  await page.locator('#hyt-join-add').click();
  await page.waitForTimeout(120);
  const styles = await page.evaluate(() => {
    const s = (window as any).HYT_ROADMAP.state;
    const id = s.edges[s.edges.length - 1].id;
    const line = document.querySelector(`.hyt-edge[data-edge="${id}"] .hyt-edge-line`) as SVGPathElement;
    return { dash: line.style.strokeDasharray, offset: line.style.strokeDashoffset, transition: line.style.transition };
  });
  expect(styles.dash).toBe('');
  expect(styles.offset).toBe('');
  expect(styles.transition).toBe('');
});
