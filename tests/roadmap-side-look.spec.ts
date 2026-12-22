import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';
test.setTimeout(120_000);

test('look at the side arrangement next to the layers one', async ({ page }) => {
  const email = 'side.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Side', role: 'student', password: DEMO_PASSWORD }) });
  expect(reg.ok).toBe(true);
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });

  const select = page.locator('#hyt-rm-track');
  const opts = await select.locator('option').evaluateAll((els) => els.map((e) => (e as HTMLOptionElement).value).filter(Boolean));
  await select.selectOption(opts[0]);
  await page.waitForTimeout(700);

  for (const term of ['python', 'design', 'marketing', 'data']) {
    await page.locator('#hyt-rm-q').fill(term);
    const hit = page.locator('#hyt-rm-results .hyt-rm-hit').first();
    if (await hit.count()) { await hit.click(); await page.waitForTimeout(400); }
  }
  const n = await page.evaluate(() => (window as any).HYT_ROADMAP.state.ids.length);
  console.log('BOXES ' + n);

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('.hyt-layout-btn[data-layout="layers"]').click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: shot('side-layers.png') });
  const layersGeom = await page.evaluate(() => {
    const g = document.getElementById('hyt-graph')!.getBoundingClientRect();
    return { graph: [Math.round(g.width), Math.round(g.height)], pageW: innerWidth };
  });
  console.log('LAYERS ' + JSON.stringify(layersGeom));

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('.hyt-layout-btn[data-layout="chain"]').click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: shot('side-chain.png') });
  const chainGeom = await page.evaluate(() => {
    const g = document.getElementById('hyt-graph')!.getBoundingClientRect();
    const cols = document.querySelectorAll('#hyt-graph .hyt-col').length;
    const nodes = Array.prototype.map.call(document.querySelectorAll('#hyt-graph .hyt-cnode'), (n: Element) => {
      const r = n.getBoundingClientRect();
      return [Math.round(r.left), Math.round(r.top), Math.round(r.width)];
    });
    return { graph: [Math.round(g.width), Math.round(g.height)], cols, nodes };
  });
  console.log('CHAIN ' + JSON.stringify(chainGeom));
});
