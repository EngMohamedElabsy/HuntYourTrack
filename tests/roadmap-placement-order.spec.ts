import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';

/* One placement rule, two views. The same plan drawn in Layers and on the side must put every box
 * in the same order, because the order comes from the plan and the grouping comes from one function
 * - a box that is third on the shelf is third in the band. */

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';

const sequence = (page: any, how: 'rows' | 'shelf') => page.evaluate((mode) => {
  const nodes = Array.prototype.map.call(document.querySelectorAll('#hyt-graph .hyt-cnode'), (n: Element) => {
    const r = n.getBoundingClientRect();
    return { id: n.getAttribute('data-id'), x: Math.round(r.left), y: Math.round(r.top) };
  });
  /* rows: top to bottom, then left to right. shelf: left to right, then top to bottom. */
  /* the shelf wraps onto a second row when it runs out of width, so reading order there is shelf by
     shelf and then left to right - bucketing the top edge by 200px keeps one shelf together */
  nodes.sort((a, b) => (mode === 'rows'
    ? (a.y - b.y) || (a.x - b.x)
    : (Math.floor(a.y / 200) - Math.floor(b.y / 200)) || (a.x - b.x)));
  return nodes.map((n) => n.id);
}, how);

test.setTimeout(120_000);

test('the same plan keeps its order in Layers and on the side', async ({ page }) => {
  const email = 'order.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Order', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });

  const select = page.locator('#hyt-rm-track');
  const opts = await select.locator('option').evaluateAll((els: Element[]) =>
    els.map((e) => (e as HTMLOptionElement).value).filter(Boolean));
  await select.selectOption(opts[0]);
  await page.waitForTimeout(700);
  for (const term of ['python', 'design', 'marketing', 'data']) {
    await page.locator('#hyt-rm-q').fill(term);
    const hit = page.locator('#hyt-rm-results .hyt-rm-hit').first();
    if (await hit.count()) { await hit.click(); await page.waitForTimeout(350); }
  }
  const plan = await page.evaluate(() => (window as any).HYT_ROADMAP.state.ids.slice());
  console.log('PLAN ' + JSON.stringify(plan));

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('.hyt-layout-btn[data-layout="layers"]').click();
  await page.waitForTimeout(900);
  const inLayers = await sequence(page, 'rows');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: shot('placement-layers.png') });

  await page.locator('.hyt-layout-btn[data-layout="chain"]').click();
  await page.waitForTimeout(900);
  const onShelf = await sequence(page, 'shelf');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: shot('placement-shelf.png') });

  console.log('LAYERS ' + JSON.stringify(inLayers));
  console.log('SHELF ' + JSON.stringify(onShelf));

  const mine = (seq: string[]) => seq.filter((id) => plan.indexOf(id) >= 0);
  expect(mine(inLayers).length, 'every box is drawn in Layers').toBe(plan.length);
  expect(mine(onShelf).length, 'every box is drawn on the shelf').toBe(plan.length);
  expect(mine(inLayers), 'Layers places them in plan order').toEqual(plan);
  expect(mine(onShelf), 'the shelf places them in plan order').toEqual(plan);
  expect(mine(inLayers), 'and the two views agree with each other').toEqual(mine(onShelf));
});
