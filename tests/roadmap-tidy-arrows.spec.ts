import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';
const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';
test.setTimeout(120_000);

test('look at the arrows after Tidy', async ({ page }) => {
  const email = 'tidy.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Tidy', role: 'student', password: DEMO_PASSWORD }) });
  expect(reg.ok).toBe(true);
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });

  for (const term of ['python', 'design', 'marketing', 'data']) {
    await page.locator('#hyt-rm-q').fill(term);
    const hit = page.locator('#hyt-rm-results .hyt-rm-hit').first();
    if (await hit.count()) { await hit.click(); await page.waitForTimeout(350); }
  }
  /* the canvas is where Tidy lives */
  await page.locator('.hyt-layout-btn[data-layout="canvas"]').click();
  await page.waitForTimeout(700);

  /* join two pairs, so there are arrows to be drawn into each other */
  const ids = await page.evaluate(() => (window as any).HYT_ROADMAP.state.ids.slice());
  const joins = [[ids[0], ids[1]], [ids[2], ids[3]]];
  for (const [a, b] of joins) {
    await page.evaluate((p) => {
      const R = (window as any).HYT_ROADMAP;
      R.join && R.join(p[0], p[1], 'then');
    }, [a, b]);
    await page.waitForTimeout(250);
  }
  const before = await page.evaluate(() => ({
    edges: ((window as any).HYT_ROADMAP.state.edges || []).length,
    paths: document.querySelectorAll('#hyt-graph .hyt-edge').length,
  }));
  console.log('BEFORE ' + JSON.stringify(before));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: shot('tidy-before.png') });

  await page.evaluate(() => { const t = document.getElementById('hyt-tidy'); if (t) t.click(); });
  await page.waitForTimeout(900);

  const after = await page.evaluate(() => {
    const paths = Array.prototype.map.call(document.querySelectorAll('#hyt-graph .hyt-edge path, #hyt-graph path.hyt-edge'), (p: Element) => {
      const r = p.getBoundingClientRect();
      return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) };
    });
    const nodes = Array.prototype.map.call(document.querySelectorAll('#hyt-graph .hyt-cnode'), (n: Element) => {
      const r = n.getBoundingClientRect();
      return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) };
    });
    /* arrows that share ink: any two edge boxes that intersect */
    let hits = 0;
    for (let i = 0; i < paths.length; i++) for (let j = i + 1; j < paths.length; j++) {
      const a = paths[i], b = paths[j];
      if (a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b) hits++;
    }
    /* arrows that cross a box */
    let through = 0;
    paths.forEach((p) => nodes.forEach((n) => { if (p.l < n.r - 4 && n.l + 4 < p.r && p.t < n.b - 4 && n.t + 4 < p.b) through++; }));
    return { paths, nodes, hits, through };
  });
  console.log('AFTER ' + JSON.stringify(after));
  await page.screenshot({ path: shot('tidy-after.png') });
});
