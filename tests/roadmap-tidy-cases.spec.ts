import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';

/* Item 5: he pressed Tidy and the arrows were drawn into each other. Four boxes and two joins do
 * not reproduce it, so these are the shapes that case does not cover, one per test. Each prints
 * what the board looks like afterwards: how many arrow pairs overlap by more than a corner, and
 * whether any arrow runs through a box. */

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';

/* Two arrows are "drawn into each other" when their strokes come within a few pixels of one
 * another along a stretch: bounding boxes overlap for any two long curves on a board, so the
 * measurement samples the real geometry instead of the boxes. */
const measure = (page: any) => page.evaluate(() => {
  const lines = Array.prototype.slice.call(document.querySelectorAll('#hyt-graph .hyt-edge .hyt-edge-line')) as SVGPathElement[];
  const nodes = Array.prototype.slice.call(document.querySelectorAll('#hyt-graph .hyt-cnode')) as Element[];
  const sampled = lines.map((p) => {
    const len = p.getTotalLength ? p.getTotalLength() : 0;
    const n = Math.max(2, Math.min(240, Math.round(len / 6)));
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i <= n; i++) { const q = p.getPointAtLength((len * i) / n); pts.push({ x: q.x, y: q.y }); }
    return pts;
  });
  /* real crossings: how many times two strokes actually intersect, segment against segment. A
     crossing that a person sees in the frame is one intersection, however steep the angle. */
  function crossCount(A: { x: number; y: number }[], B: { x: number; y: number }[]) {
    let n = 0;
    for (let i = 1; i < A.length; i++) {
      const a1 = A[i - 1], a2 = A[i];
      for (let j = 1; j < B.length; j++) {
        const b1 = B[j - 1], b2 = B[j];
        const d = (a2.x - a1.x) * (b2.y - b1.y) - (a2.y - a1.y) * (b2.x - b1.x);
        if (Math.abs(d) < 1e-9) continue;
        const t = ((b1.x - a1.x) * (b2.y - b1.y) - (b1.y - a1.y) * (b2.x - b1.x)) / d;
        const u = ((b1.x - a1.x) * (a2.y - a1.y) - (b1.y - a1.y) * (a2.x - a1.x)) / d;
        if (t > 0.01 && t < 0.99 && u > 0.01 && u < 0.99) n++;
      }
    }
    return n;
  }
  /* which two boxes each crossing is between, so "unavoidable" can be argued rather than asserted */
  const R = (window as any).HYT_ROADMAP;
  const byEdge: Record<string, { from: string; to: string }> = {};
  ((R && R.state && R.state.edges) || []).forEach((e: any) => {
    const name = (id: string) => {
      const item = (R.items && R.items().find((c: any) => c.id === id)) || null;
      return item ? String(item.title).slice(0, 28) : id;
    };
    byEdge[e.id] = { from: name(e.from), to: name(e.to) };
  });
  const crossings: any[] = [];
  for (let i = 0; i < sampled.length; i++) for (let j = i + 1; j < sampled.length; j++) {
    const n = crossCount(sampled[i], sampled[j]);
    if (n) {
      const ea = lines[i].parentElement?.getAttribute('data-edge') || '';
      const eb = lines[j].parentElement?.getAttribute('data-edge') || '';
      crossings.push({ pair: [i, j], crosses: n,
        a: byEdge[ea] ? byEdge[ea].from + ' -> ' + byEdge[ea].to : ea,
        b: byEdge[eb] ? byEdge[eb].from + ' -> ' + byEdge[eb].to : eb });
    }
  }
  const pairs: any[] = [];
  for (let i = 0; i < sampled.length; i++) for (let j = i + 1; j < sampled.length; j++) {
    /* how long the two strokes stay within 6px of each other, in pixels of the first stroke: a
       crossing touches for a moment, a pair drawn into each other runs together for a stretch */
    let run = 0, best = 0;
    const step = sampled[i].length > 1 ? 6 : 6;
    sampled[i].forEach((a) => {
      let near = false;
      for (let k = 0; k < sampled[j].length; k++) {
        const b = sampled[j][k];
        if (Math.abs(a.x - b.x) < 6 && Math.abs(a.y - b.y) < 6) { near = true; break; }
      }
      run = near ? run + step : 0;
      best = Math.max(best, run);
    });
    if (best >= 24) pairs.push({ pair: [i, j], runPx: best, edges: [lines[i].parentElement?.getAttribute('data-edge'), lines[j].parentElement?.getAttribute('data-edge')] });
  }
  /* the sample points are in the drawing's own coordinates, so each card is mapped into the same
     space before anything is compared: a screen rect against a drawing point counts every arrow as
     crossing every card */
  let through = 0;
  const anyPath = lines[0];
  const inv = anyPath && anyPath.getScreenCTM ? anyPath.getScreenCTM()!.inverse() : null;
  if (inv) {
    const boxes = nodes.map((n) => {
      const box = (n.querySelector('.hyt-node') || n) as Element;
      const r = box.getBoundingClientRect();
      const p1 = new DOMPoint(r.left, r.top).matrixTransform(inv);
      const p2 = new DOMPoint(r.right, r.bottom).matrixTransform(inv);
      return { l: Math.min(p1.x, p2.x), t: Math.min(p1.y, p2.y), r: Math.max(p1.x, p2.x), b: Math.max(p1.y, p2.y) };
    });
    sampled.forEach((pts) => boxes.forEach((b) => pts.forEach((q) => {
      if (q.x > b.l + 8 && q.x < b.r - 8 && q.y > b.t + 8 && q.y < b.b - 8) through++;
    })));
  }
  return { edges: lines.length, nodes: nodes.length, overlaps: pairs, crossings, through };
});

async function fresh(page: any, label: string) {
  const email = label + '.' + Date.now() + Math.random().toString(36).slice(2, 6) + '@example.com';
  const reg = await fetch(API + '/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Case', role: 'student', password: DEMO_PASSWORD }) });
  expect(reg.ok).toBe(true);
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });
}

async function addCourses(page: any, terms: string[]) {
  for (const term of terms) {
    await page.locator('#hyt-rm-q').fill(term);
    const hit = page.locator('#hyt-rm-results .hyt-rm-hit').first();
    /* the box answers from the site's own search, so the first hit arrives one round trip after the
       typing rather than in the same tick: wait for it the way a reader waits for it */
    await hit.waitFor({ state: 'visible', timeout: 20000 }).catch(() => {
      throw new Error('the search offered nothing for "' + term + '": a term the site cannot answer is a stale test, not a slow page');
    });
    await hit.click();
    await page.waitForTimeout(300);
  }
}

const ids = (page: any) => page.evaluate(() => (window as any).HYT_ROADMAP.state.ids.slice());
/* the page's own Join bar: pick the two boxes, pick what the arrow means, press Add arrow */
const join = async (page: any, a: string, b: string) => {
  await page.locator('#hyt-join-from').selectOption(a);
  await page.locator('#hyt-join-to').selectOption(b);
  const kind = page.locator('#hyt-join-kind');
  const opts = await kind.locator('option').evaluateAll((els: Element[]) =>
    els.map((e) => (e as HTMLOptionElement).value).filter(Boolean));
  if (opts.length) await kind.selectOption(opts[0]);
  await page.locator('#hyt-join-add').click();
  await page.waitForTimeout(350);
};
const tidy = async (page: any) => {
  await page.evaluate(() => { const t = document.getElementById('hyt-tidy'); if (t) t.click(); });
  await page.waitForTimeout(700);
};
const canvas = async (page: any) => {
  await page.locator('.hyt-layout-btn[data-layout="canvas"]').click();
  await page.waitForTimeout(500);
};

test.setTimeout(150_000);

test('case A: a fill pressed again after adding a box to a tidied plan', async ({ page }) => {
  await fresh(page, 'tidyA');
  await addCourses(page, ['python', 'design', 'marketing']);
  await canvas(page);
  await tidy(page);
  await addCourses(page, ['data']);
  await tidy(page);
  const m = await measure(page);
  console.log('CASE A ' + JSON.stringify(m));
  await page.evaluate(() => window.scrollTo(0, 700));
  await page.screenshot({ path: shot('tidy-case-a.png') });
});

test('case B: arrows added after a tidy', async ({ page }) => {
  await fresh(page, 'tidyB');
  await addCourses(page, ['python', 'design', 'marketing', 'data']);
  await canvas(page);
  await tidy(page);
  const list = await ids(page);
  await join(page, list[0], list[1]);
  await join(page, list[2], list[3]);
  await page.waitForTimeout(500);
  const m = await measure(page);
  console.log('CASE B ' + JSON.stringify(m));
  await page.evaluate(() => window.scrollTo(0, 700));
  await page.screenshot({ path: shot('tidy-case-b.png') });
});

test('case C: three in a row joined in pairs, then tidy', async ({ page }) => {
  await fresh(page, 'tidyC');
  await addCourses(page, ['python', 'design', 'marketing']);
  await canvas(page);
  const list = await ids(page);
  await join(page, list[0], list[1]);
  await join(page, list[1], list[2]);
  await page.waitForTimeout(400);
  await tidy(page);
  const m = await measure(page);
  console.log('CASE C ' + JSON.stringify(m));
  await page.evaluate(() => window.scrollTo(0, 700));
  await page.screenshot({ path: shot('tidy-case-c.png') });
});

test('case D: two joined boxes tidied twice', async ({ page }) => {
  await fresh(page, 'tidyD');
  await addCourses(page, ['python', 'design']);
  await canvas(page);
  const list = await ids(page);
  await join(page, list[0], list[1]);
  await page.waitForTimeout(400);
  await tidy(page);
  await tidy(page);
  const m = await measure(page);
  console.log('CASE D ' + JSON.stringify(m));
  await page.evaluate(() => window.scrollTo(0, 700));
  await page.screenshot({ path: shot('tidy-case-d.png') });
});

test('case E: boxes of different widths joined, then tidy', async ({ page }) => {
  await fresh(page, 'tidyE');
  /* terms the site's own search answers. The Portuguese title is stored with its accents, and a
     search typed without them finds nothing on this stack, so the term is the word that matches:
     'python' brings back "Introdução à Ciência da Computação com Python Parte 1", which is the wide
     box, and 'ux' the narrow one. */
  await addCourses(page, ['python', 'ux']);
  /* a box of his own is the narrow one: the ADD row's own-box kind opens the bar */
  await page.locator('#hyt-add-type-own').click();
  await page.locator('#hyt-own-label').fill('Short');
  await page.locator('#hyt-own-add').click();
  await page.waitForTimeout(500);
  await canvas(page);
  const list = await ids(page);
  if (list.length >= 2) await join(page, list[0], list[1]);
  await page.waitForTimeout(400);
  await tidy(page);
  const m = await measure(page);
  console.log('CASE E ' + JSON.stringify(m));
  await page.evaluate(() => window.scrollTo(0, 700));
  await page.screenshot({ path: shot('tidy-case-e.png') });
});

/* Case F: the chain arrows the page draws on a seeded plan - the only arrows in the app that nobody
 * pressed. Measured before any tidy (so a fault there is the drawing, not the tidy) and then after
 * two tidies (a second pass is where a drawn arrow is re-anchored against boxes that moved). */
test('case F: the arrows the page draws on a seeded plan, before and after two tidies', async ({ page }) => {
  await fresh(page, 'tidyF');
  const select = page.locator('#hyt-rm-track');
  const opts = await select.locator('option').evaluateAll((els: Element[]) =>
    els.map((e) => (e as HTMLOptionElement).value).filter(Boolean));
  /* A TRACK WITH A LADDER, NOT THE FIRST TRACK IN THE LIST. The offer this case seeds from is drawn
     from the track's ladder, so a track with none has nothing to put on the plan and draws no
     button. The first option is now "Other" - a track with no ladder - so opts[0] produced a board
     with no bands and no offer, and the case could not begin. Same choice the canvas-controls spec
     makes, and for the same reason. */
  const withLadder = opts.indexOf('agriculture') >= 0 ? 'agriculture' : opts[1] || opts[0];
  await select.selectOption(withLadder);
  await page.waitForTimeout(900);

  const seed = page.getByRole('button', { name: /Put all \d+ steps on my plan/i }).first();
  await expect(seed, `the ladder offer on track "${withLadder}": it is drawn only on an empty board, in the layers view, for a track that has a ladder`).toBeVisible({ timeout: 15000 });
  await seed.click();
  await page.waitForTimeout(1200);

  const boxes = await page.evaluate(() => (window as any).HYT_ROADMAP.state.ids.length);
  const drawnBefore = await page.evaluate(() => ((window as any).HYT_ROADMAP.state.edges || [])
    .filter((e: any) => e.chain === true).length);
  const untouched = await measure(page);
  console.log('CASE F untouched ' + JSON.stringify({ boxes, drawnEdges: drawnBefore, ...untouched }));
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.screenshot({ path: shot('tidy-case-f-untouched.png') });

  await canvas(page);
  await tidy(page);
  const once = await measure(page);
  console.log('CASE F after one tidy ' + JSON.stringify(once));
  await tidy(page);
  const twice = await measure(page);
  console.log('CASE F after two tidies ' + JSON.stringify(twice));
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.screenshot({ path: shot('tidy-case-f-tidied.png') });
});

/* Case G: one box with three outgoing arrows into the same column - the case a fan has to survive
 * without pushing an arrow off the card's edge or through its title. */
test('case G: three arrows leave one box for the same column', async ({ page }) => {
  await fresh(page, 'tidyG');
  await addCourses(page, ['python', 'design', 'marketing', 'data']);
  await canvas(page);
  const list = await ids(page);
  await join(page, list[0], list[1]);
  await join(page, list[0], list[2]);
  await join(page, list[0], list[3]);
  await page.waitForTimeout(500);
  await tidy(page);

  const fan = await page.evaluate((root) => {
    const paths = Array.prototype.map.call(
      document.querySelectorAll('#hyt-graph .hyt-edge .hyt-edge-line'),
      (p: Element) => p.getAttribute('d') || '');
    const starts = paths.map((d) => {
      const m = d.match(/^M([-\d.]+) ([-\d.]+)/);
      return m ? { x: Number(m[1]), y: Number(m[2]) } : null;
    }).filter(Boolean) as { x: number; y: number }[];
    /* the anchors that leave the box with three arrows: the ones nearest its right or bottom edge */
    const node = document.querySelector('#hyt-graph .hyt-cnode[data-id="' + root + '"]');
    const r = node ? node.getBoundingClientRect() : null;
    const cv = document.querySelector('.hyt-cv') as HTMLElement | null;
    const world = document.querySelector('.hyt-cv-world') as HTMLElement | null;
    let box: any = null;
    if (node && world) {
      const wr = world.getBoundingClientRect();
      const nr = node.getBoundingClientRect();
      const k = wr.width / (world.offsetWidth || 1) || 1;
      box = { x: (nr.left - wr.left) / k, y: (nr.top - wr.top) / k, w: nr.width / k, h: nr.height / k };
    }
    let near = 0;
    const onBox = starts.filter((s) => box && Math.abs(s.x - (box.x + box.w)) < 14 && s.y > box.y - 4 && s.y < box.y + box.h + 4);
    onBox.sort((a, b) => a.y - b.y);
    let minGap = Infinity;
    for (let i = 1; i < onBox.length; i++) minGap = Math.min(minGap, Math.abs(onBox[i].y - onBox[i - 1].y));
    /* an anchor off the card's edge would be outside the card's span by more than the gap */
    const offEdge = box ? starts.filter((s) => s.x > box.x + box.w + 16 && s.x < box.x + box.w + 2).length : 0;
    near = onBox.length;
    return { paths: paths.length, anchorsOnSource: near, minGap: isFinite(minGap) ? Math.round(minGap) : null, offEdge, box: box ? { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h) } : null };
  }, list[0]);
  console.log('CASE G ' + JSON.stringify({ ...fan, ...(await measure(page)) }));
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.screenshot({ path: shot('tidy-case-g.png') });
});
