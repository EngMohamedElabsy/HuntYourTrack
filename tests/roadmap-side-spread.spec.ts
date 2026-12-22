import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';

/* The side arrangement must read as a flow, not as a layer pushed to one side. Boxes he added
 * himself have no layer, so they all used to land in the one "no layer" column and stack down it.
 * They spread along the shelf in the order he added them now. */

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';

test.setTimeout(120_000);

test('self-added boxes spread across the side arrangement', async ({ page }) => {
  const email = 'spread.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Spread', role: 'student', password: DEMO_PASSWORD }),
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
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('.hyt-layout-btn[data-layout="chain"]').click();
  await page.waitForTimeout(1000);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: shot('side-spread-1280.png') });

  const geometry = await page.evaluate(() => {
    const nodes = Array.prototype.map.call(document.querySelectorAll('#hyt-graph .hyt-cnode'), (n: Element) => {
      const r = n.getBoundingClientRect();
      return { x: Math.round(r.left), y: Math.round(r.top) };
    });
    const cols = document.querySelectorAll('#hyt-graph .hyt-col').length;
    const loose = document.querySelectorAll('#hyt-graph .hyt-col-loose').length;
    return { nodes, cols, loose };
  });
  console.log('SIDE ' + JSON.stringify(geometry));
  /* the four boxes he added: no two of them share a column any more */
  const xs = new Set(geometry.nodes.map((n: any) => n.x));
  expect(xs.size, 'the self-added boxes are spread across the shelf, not stacked in one column').toBeGreaterThan(1);
  expect(geometry.loose, 'each self-added box has its own column').toBeGreaterThanOrEqual(4);
});

test('one deleted from the middle of the order leaves the rest in order', async ({ page }) => {
  const email = 'spread2.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Spread2', role: 'student', password: DEMO_PASSWORD }) });
  expect(reg.ok).toBe(true);
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });

  const select = page.locator('#hyt-rm-track');
  const opts = await select.locator('option').evaluateAll((els: Element[]) =>
    els.map((e) => (e as HTMLOptionElement).value).filter(Boolean));
  await select.selectOption(opts[0]);
  await page.waitForTimeout(600);
  for (const term of ['python', 'design', 'marketing']) {
    await page.locator('#hyt-rm-q').fill(term);
    const hit = page.locator('#hyt-rm-results .hyt-rm-hit').first();
    if (await hit.count()) { await hit.click(); await page.waitForTimeout(300); }
  }
  await page.locator('.hyt-layout-btn[data-layout="chain"]').click();
  await page.waitForTimeout(900);
  const three = await page.evaluate(() => Array.prototype.map.call(document.querySelectorAll('#hyt-graph .hyt-cnode'),
    (n: Element) => ({ id: n.getAttribute('data-id'), x: Math.round(n.getBoundingClientRect().left) })));
  console.log('THREE ' + JSON.stringify(three));
  const middle = three[1];
  await page.evaluate((id) => {
    const b = document.querySelector('#hyt-graph .hyt-cnode[data-id="' + id + '"] [data-remove]') as HTMLElement | null;
    if (b) b.click();
  }, middle.id);
  await page.waitForTimeout(900);
  const after = await page.evaluate(() => Array.prototype.map.call(document.querySelectorAll('#hyt-graph .hyt-cnode'),
    (n: Element) => ({ id: n.getAttribute('data-id'), x: Math.round(n.getBoundingClientRect().left) })));
  console.log('AFTER-DELETE ' + JSON.stringify(after));
  expect(after.length, 'two boxes left').toBe(2);
  expect(new Set(after.map((n: any) => n.x)).size, 'each still has its own column').toBe(2);
  expect(after.map((n: any) => n.id).join(','), 'the rest keep their order').toBe(
    three.filter((n: any) => n.id !== middle.id).map((n: any) => n.id).join(','));
  await page.screenshot({ path: shot('side-spread-after-delete.png') });
});
