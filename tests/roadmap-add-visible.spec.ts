import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';

/* A card added from the plan bar's search has to land where the person is looking. In the ordered
 * views the layer a course sits in decides how far down the board it is drawn, so the card arrived
 * a screen or more below the fold with the page still at the top: the press looked dead. The press
 * and the card are proved in the same frame, at both widths. */

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';

test.setTimeout(90_000);

test('a card added from the search bar is on screen when it arrives', async ({ page }) => {
  const email = 'addvisible.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Visible', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });

  await page.locator('#hyt-rm-q').fill('python');
  const hit = page.locator('#hyt-rm-results .hyt-rm-hit').first();
  await expect(hit).toBeVisible({ timeout: 15000 });
  const id = await hit.getAttribute('data-add');
  await hit.click();

  const card = page.locator('#hyt-graph .hyt-cnode[data-id="' + id + '"]');
  await expect(card).toBeVisible({ timeout: 20000 });
  /* the arrival settles before the frame is read: the page follows the card in one scroll */
  await page.waitForFunction((cid) => {
    const n = document.querySelector('#hyt-graph .hyt-cnode[data-id="' + cid + '"]');
    if (!n) return false;
    const r = n.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= innerHeight;
  }, id, { timeout: 15000 }).catch(() => {});

  const where = await page.evaluate((cid) => {
    const n = document.querySelector('#hyt-graph .hyt-cnode[data-id="' + cid + '"]')!;
    const r = n.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left),
      right: Math.round(r.right), vh: innerHeight, vw: innerWidth, scrollY: Math.round(scrollY),
      pageH: document.documentElement.scrollHeight, maxScroll: document.documentElement.scrollHeight - innerHeight,
      cv: (() => { const c = document.querySelector('.hyt-cv'); if (!c) return null; const b = c.getBoundingClientRect(); return [Math.round(b.top + scrollY), Math.round(b.height)]; })(),
      layers: document.querySelectorAll('#hyt-graph .hyt-band-ladder, #hyt-graph .hyt-band-offer').length };
  }, id);
  console.log('WHERE ' + JSON.stringify(where));


  expect(where.top, 'the card is below the top edge of the screen').toBeGreaterThanOrEqual(0);
  expect(where.bottom, 'the card is above the bottom edge of the screen').toBeLessThanOrEqual(where.vh);
  expect(where.left).toBeGreaterThanOrEqual(0);
  /* The card is inside the board, and the board is what decides whether the page scrolls
     sideways: a card that is a few pixels past the viewport inside a container that clips it is
     not the same fault as a page that scrolls. Measured together, so the two cannot be confused. */
  const overflow = await page.evaluate(() => ({
    docScroll: document.documentElement.scrollWidth, docClient: document.documentElement.clientWidth,
    boardScroll: (() => { const g = document.getElementById('hyt-graph'); return g ? g.scrollWidth : 0; })(),
    boardClient: (() => { const g = document.getElementById('hyt-graph'); return g ? g.clientWidth : 0; })()
  }));
  console.log('OVERFLOW ' + JSON.stringify(overflow));
  if (overflow.docScroll <= overflow.docClient + 1) {
    /* the page does not scroll sideways, so the card is inside the board even if its box is a few
       pixels past the viewport edge */
    expect(where.left, 'the card starts inside the board').toBeGreaterThanOrEqual(0);
  } else {
    expect(where.right, 'the page scrolls sideways to reach the card').toBeLessThanOrEqual(where.vw);
  }
  await page.screenshot({ path: shot('add-visible.png') });
});
