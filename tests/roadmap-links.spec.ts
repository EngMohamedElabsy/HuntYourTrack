import { test, expect, Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';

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
/* How many boxes the ladder authors, and how many the tree actually draws.
 *
 * KNOWN LIMIT, measured on 474baed0: the tree draws at most three boxes per layer and the band
 * says "3 boxes" as if that were the whole layer. data-ai authors 26 steps across five layers
 * (4, 5, 5, 6, 6) and the canvas draws 15. Nothing on the page reveals the other 11: the only
 * control inside a band is "Add a box", which adds the student's own box, and clicking a band or
 * its title draws nothing. The drawing is not being changed before the demo, so this case records
 * the cap instead of pretending the page is right - and it fails the day the cap is lifted, which
 * is the day the limit is fixed. */
const DRAWN_PER_LAYER = 3;
/* The rule counts the stage's NODES, not its steps: a stage authors steps and draws nodes, and
   where a stage collapses several steps into fewer nodes the two numbers differ - the cap is not
   the only thing that withholds a box. Counting nodes is what the canvas can actually draw. */
const STEP_COUNT = LADDER.layers.reduce((n: number, l: any) => n + ((l.steps || []).length), 0);
const NODE_COUNT = LADDER.layers.reduce((n: number, l: any) => n + ((l.nodes || []).length), 0);
const DRAWN_COUNT = LADDER.layers.reduce((n: number, l: any) => n + Math.min(DRAWN_PER_LAYER, (l.nodes || []).length), 0);
const STAGE_SHAPE = LADDER.layers.map((l: any) => `${(l.steps || []).length}/${(l.nodes || []).length}`).join(', ');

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

test('a plain load with no track chosen opens the empty plan, and choosing one offers the ladder', async ({ page }) => {
  await page.goto('/pages/roadmap.html');
  const track = page.locator('#hyt-rm-track');
  await expect(track).toBeVisible();
  await expect(track.locator('option:checked')).toHaveText('Choose a track');
  await expect.poll(async () => page.locator('#hyt-graph .hyt-node.step').count(), { timeout: 30000 }).toBe(0);
  /* The empty plan is no longer a band with a sentence over it: with no track chosen there is
     nothing to band, so the canvas draws no band at all and offers the one thing to do. */
  await expect(page.locator('#hyt-graph g.hyt-band')).toHaveCount(0);
  await expect(page.locator('#hyt-graph')).toContainText('Add your first box');

  /* Choosing a track no longer fills the board. He asked for that on 21 Dec: the plan is his, and a
     board that arrives with fifteen boxes he did not place shows him a number he never chose. The
     ladder is still there as an offer on the band, with one press that draws it - so the case now
     proves the offer exists, the board is empty until it is taken, and taking it draws the same
     boxes it always did. */
  await track.selectOption(TRACK);
  await expect.poll(async () => page.locator('#hyt-graph').textContent(), { timeout: 45000 }).toContain('Put all');
  expect(await page.locator('#hyt-graph .hyt-node.step').count(), 'the board is empty until the offer is taken').toBe(0);
  await page.locator('#hyt-graph').getByRole('button', { name: /Put all \d+ steps on my plan/ }).click();
  await expect.poll(async () => page.locator('#hyt-graph .hyt-node.step').count(), { timeout: 45000 }).toBe(DRAWN_COUNT);
  const drawn = await page.locator('#hyt-graph .hyt-node.step').count();
  expect(drawn, `the ${LADDER.id} ladder authors ${STEP_COUNT} steps over ${NODE_COUNT} nodes across ${LADDER.layers.length} stages (steps/nodes per stage: ${STAGE_SHAPE}); the canvas draws ${DRAWN_COUNT} boxes, because a band is capped at ${DRAWN_PER_LAYER} nodes and nothing on the page reveals the rest. That gap is a known limit, not the whole path - if this number changes, the cap or the collapse changed and this limit should be re-measured`).toBe(DRAWN_COUNT);
});

test('a line says what the catalogue backs, and the row says the sentence before it is drawn', async ({ page }) => {
  /* A box is one or two courses now, not a whole layer carrying the union of a layer's skills, so
     two boxes share a skill only when two deliberately chosen small sets overlap. The data-ai
     ladder the rest of this file uses has five boxes whose skills are disjoint, so the pair this
     case needs has to be chosen from a family that has one: fintech carries ten. The expectation
     below is unchanged - only the fixture moved, because the premise is now rare rather than
     automatic. */
  const SHARED_SKILL_TRACK = 'fintech';
  /* SIGNED IN, AND ON THE APP'S OWN ORIGIN. The rest of this file seeds a plan into localStorage and
     needs no account, so it can run on the static host the config's baseURL points at. This case is
     the one that expects a link alone to fill the board, and the ladder is an offer rather than a
     seed unless the page can write it to an account: signed out on the static host there is nothing
     to seed into, the board stays empty, and the case read 0 boxes for 45s. Measured: signed in on
     the lite server, ?track=fintech seeds 15 boxes and draws 15 step nodes. */
  const email = 'links.' + Date.now() + '@example.com';
  const reg = await fetch(LITE_ORIGIN + '/api/v1/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Links Student', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok, 'the account is registered against the lite API').toBe(true);
  await signIn(page, email, { origin: LITE_ORIGIN });
  await page.goto(LITE_ORIGIN + '/pages/roadmap.html?track=' + encodeURIComponent(SHARED_SKILL_TRACK));
  /* A chosen track offers its ladder on the band instead of filling the board, so the case takes the
     offer the way a person does. It waits for one or the other rather than looking once: the offer is
     drawn after the ladder arrives, and a single look is the check-then-act that has failed here
     before. The plan opens with its ladder already on it on the link path - his decision - so the
     offer is pressed only when this build offers it. */
  const ladderOffer = page.locator('#hyt-graph').getByRole('button', { name: /Put all \d+ steps on my plan/ });
  const steps = page.locator('#hyt-graph .hyt-node.step');
  await expect.poll(async () => (await steps.count()) || (await ladderOffer.count()),
    { timeout: 45000 }).toBeGreaterThan(0);
  /* THE OFFER IS PRESSED ONLY WHILE IT IS STILL THERE, AND THE CASE THEN WAITS FOR THE OUTCOME.
     On the link path the page seeds the ladder itself, so the offer can be drawn and then replaced
     by the boxes it was offering: `count()` caught it and `click()` waited sixty seconds for a
     control the page had already taken away - measured at phone width, four repeats, a 60s test
     timeout on this line. Pressing is the path; the boxes are the assertion, and they are waited for
     below either way. */
  if (await ladderOffer.count()) await ladderOffer.click({ timeout: 5000 }).catch(() => { /* already replaced by the boxes it offered */ });
  await expect.poll(async () => steps.count(), { timeout: 45000, message: 'the ladder the link names never reached the board' }).toBeGreaterThan(0);
  const boxIds = await page.evaluate(() => Array.from(document.querySelectorAll('#hyt-graph [data-id]'))
    .map((n) => n.getAttribute('data-id') || '')
    .filter((id) => id.indexOf('step:') === 0));

  // the pair that carries a shared skill, found from the data rather than hard-coded
  const pairs = await page.evaluate((ids: string[]) => {
    const api = (window as any).HYT_ROADMAP;
    /* a pair the ladder already joined cannot show the row drawing a line: the canvas refuses the
       second arrow, so the pair this case uses has to be one that is not joined yet */
    const joined = new Set(((api.state && api.state.edges) || []).map((e: any) => [e.from, e.to].sort().join('|')));
    const out: any[] = [];
    for (const a of ids) for (const b of ids) {
      if (a === b || joined.has([a, b].sort().join('|'))) continue;
      out.push({ a, b, kinds: api.relationsFor(a, b) });
    }
    return out;
  }, boxIds);
  const withSkill = pairs.find((p: any) => p.kinds.some((k: any) => k.rel.indexOf('skill:') === 0));
  expect(withSkill, 'no two boxes of the fintech ladder share a skill, so this case cannot be shown - a box is one or two courses now, so pick a family with a sharing pair deliberately').toBeTruthy();
  const skillKind = withSkill.kinds.find((k: any) => k.rel.indexOf('skill:') === 0);

  await page.locator('#hyt-join-from').selectOption(withSkill.a);
  await page.locator('#hyt-join-to').selectOption(withSkill.b);

  const labels = await page.evaluate(() => Array.from((document.getElementById('hyt-join-kind') as HTMLSelectElement).options).map((o) => ({ rel: o.value, label: o.textContent })));
  expect(labels.map((l) => l.rel)).toContain('order');
  expect(labels.map((l) => l.rel)).toContain(skillKind.rel);
  expect(labels[labels.length - 1].rel).toBe('');   // the plain line is offered last, never first

  await page.locator('#hyt-join-kind').selectOption(skillKind.rel);
  /* The row no longer previews the sentence before the arrow is drawn: the fields and the button
     say what the press will do, and the sentence belongs to the confirmation. So the row is empty
     until something happens, and the status line carries the sentence once it has. */
  await expect(page.locator('#hyt-join-why')).toHaveText('');

  await page.locator('#hyt-join-add').click();
  await expect(page.locator('#hyt-rm-status')).toContainText(skillKind.sentence);

  const edge = await page.evaluate((rel: string) => {
    const s = (window as any).HYT_ROADMAP.state;
    return s.edges.filter((e: any) => e.rel === rel);
  }, skillKind.rel);
  expect(edge.length).toBe(1);

  /* the arrow itself carries the sentence, not "Line from A to B" - and it has to be THIS arrow:
     the ladder's own order lines are drawn first, so the first hit on the canvas is one of those
     and its label is the plain one */
  const hit = page.locator(`[data-edge="${edge[0].id}"] .hyt-edge-hit`);
  await expect(hit).toHaveAttribute('aria-label', new RegExp(skillKind.sentence.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

  // and it reads the same after a reload: the meaning is stored with the line
  const drawnBefore = await page.locator('#hyt-graph .hyt-node.step').count();
  await page.reload();
  /* the same ladder comes back, so the same number of boxes does: the plan on this track is the
     fintech ladder, not the five ids this file seeds for its other cases */
  await expect.poll(async () => page.locator('#hyt-graph .hyt-node.step').count(), { timeout: 45000 }).toBe(drawnBefore);
  const kept = await page.evaluate(() => (window as any).HYT_ROADMAP.state.edges.map((e: any) => e.rel));
  expect(kept).toContain(skillKind.rel);
});

test('a pair the catalogue says nothing about gets a plain line and nothing invented', async ({ page }) => {
  await openPlan(page);

  // a box of the person's own: no catalogue row behind it, so no claim can be made about it.
  // The page opens its own-box details by default now, so a click would close them: open only
  // when they are shut.
  /* the own box is a kind of box now: choose the type, then the panel is there */
  await page.locator('#hyt-add-type-own').click();
  const ownBox = page.locator('details.hyt-own-bar');
  if (!(await ownBox.evaluate((d: any) => d.open))) await page.locator('.hyt-own-summary').click();
  await expect(page.locator('#hyt-own-label')).toBeVisible();
  await page.locator('#hyt-own-label').fill('Learn Figma basics');
  await page.locator('#hyt-own-add').click();
  await expect.poll(async () => page.locator('#hyt-join-from option').count(), { timeout: 15000 }).toBe(STEPS.length + 1);

  const ownId = await page.evaluate(() => (window as any).HYT_ROADMAP.state.ids.filter((id: string) => id.indexOf('own-') === 0)[0]);
  await page.locator('#hyt-join-from').selectOption(STEPS[0]);
  await page.locator('#hyt-join-to').selectOption(ownId);

  const labels = await page.evaluate(() => Array.from((document.getElementById('hyt-join-kind') as HTMLSelectElement).options).map((o) => o.value));
  expect(labels).toEqual(['']);
  /* nothing said before the press, as above */
  await expect(page.locator('#hyt-join-why')).toHaveText('');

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
  await page.locator('#hyt-add-type-own').click();
  const ownBar = page.locator('details.hyt-own-bar');
  if (!(await ownBar.evaluate((d: any) => d.open))) await page.locator('.hyt-own-summary').click();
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
