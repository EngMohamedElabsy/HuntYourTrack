import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';
import { namePlanIfAsked } from './support/roadmap-plan';

/* Every empty state that tells a person to add a box lets them add one. Layers and the chain drew
 * the "Add your first box" control; Free canvas drew the sentence without it, so a new plan on the
 * canvas had nothing to press. Same control, same handler, and pressing it puts a box on the board. */

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';

test.setTimeout(90_000);

test('the empty Free canvas carries the add control and it adds a box', async ({ page }) => {
  const email = 'canvascta.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Canvas CTA', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');

  /* the canvas is the page's own default layout, and it is the empty plan that matters here */
  const canvasBtn = page.locator('.hyt-layout-btn[data-layout="canvas"]');
  await expect(canvasBtn).toHaveAttribute('aria-pressed', 'true', { timeout: 25000 });

  const cta = page.getByRole('button', { name: 'Add your first box' });
  await expect(cta).toBeVisible({ timeout: 20000 });
  const geometry = await page.evaluate(() => {
    const host = document.getElementById('hyt-graph')!.getBoundingClientRect();
    const btn = document.querySelector('.hyt-empty-cta')!.getBoundingClientRect();
    const line = document.querySelector('.hyt-graph-empty')!.getBoundingClientRect();
    const join = document.getElementById('hyt-join-bar')!.getBoundingClientRect();
    return {
      host: [Math.round(host.top), Math.round(host.height)],
      button: [Math.round(btn.top), Math.round(btn.height)],
      line: [Math.round(line.top), Math.round(line.height)],
      join: [Math.round(join.top), Math.round(join.height)],
    };
  });
  console.log('GEOMETRY ' + JSON.stringify(geometry));
  /* the sentence and the button sit inside the board, not up over the join bar above it */
  expect(geometry.button[0], 'the control is inside the board').toBeGreaterThanOrEqual(geometry.host[0]);
  expect(geometry.line[0], 'the sentence is inside the board').toBeGreaterThanOrEqual(geometry.host[0]);
  expect(geometry.line[0] + geometry.line[1], 'the sentence is clear of the button').toBeLessThanOrEqual(geometry.button[0] - 6);
  expect(geometry.host[0], 'the board is below the join bar').toBeGreaterThanOrEqual(geometry.join[0] + geometry.join[1] - 2);
  await page.screenshot({ path: shot('empty-canvas-cta.png') });

  /* the press does what its words say: the box panel opens, and a box goes on the board */
  await cta.click();
  await expect(page.locator('#hyt-own-label')).toBeVisible({ timeout: 15000 });
  await page.locator('#hyt-own-label').fill('Canvas first box');
  await page.locator('#hyt-own-add').click();
  /* the plan is new and has no name, so the box is held and the naming form opens: Create is the
     write that carries it, under a name a person typed */
  const pushed = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/roadmap'), { timeout: 20000 });
  expect(await namePlanIfAsked(page, 'Free canvas plan'), 'the empty plan asked for a name').toBe(true);
  expect((await pushed).ok(), 'the box reached the account').toBe(true);

  const board = await page.evaluate(() => ({
    ids: (window as any).HYT_ROADMAP.state.ids.length,
    cards: document.querySelectorAll('#hyt-graph .hyt-cnode').length,
    cta: document.querySelectorAll('.hyt-empty-cta').length,
  }));
  console.log('BOARD ' + JSON.stringify(board));
  expect(board.ids).toBe(1);
  expect(board.cards).toBe(1);
  expect(board.cta, 'the empty control is gone once there is a box').toBe(0);
  await page.screenshot({ path: shot('empty-canvas-after-add.png') });
});
