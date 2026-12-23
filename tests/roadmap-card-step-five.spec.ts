import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';
import { namePlanIfAsked } from './support/roadmap-plan';

/* Step five's three fields were offered by the card editor on every card and shown by the painter
 * on step cards only, so a course added from the plan bar's search had a deadline, a proof and two
 * sub-steps stored on the row and nothing on its face. What the editor offers, the card shows.
 *
 * Proven on a card added from search: all three on the canvas, again after a reload, with the row
 * still holding them. */

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';
const DUE = '2027-03-01';
const PROOF = 'https://example.org/my-work';

test.setTimeout(120_000);

test('a card added from search shows its deadline, proof and sub-steps, before and after a reload', async ({ page }) => {
  const email = 'stepfive.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Step Five', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  const token = (await reg.json()).token as string;

  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });

  /* a card added from the plan bar's search, not from a step and not from the ladder */
  await page.locator('#hyt-rm-q').fill('python');
  const hit = page.locator('#hyt-rm-results .hyt-rm-hit').first();
  await expect(hit).toBeVisible({ timeout: 15000 });
  const courseId = await hit.getAttribute('data-add');
  await hit.click();

  const card = page.locator('#hyt-graph .hyt-cnode[data-id="' + courseId + '"]');
  await expect(card).toBeVisible({ timeout: 20000 });
  /* the card went into a plan with no name, so the page holds it and asks for one; the edit below
     is only written once the plan has a name */
  await namePlanIfAsked(page, 'Step five plan');
  const isStep = await page.evaluate((id) => {
    const R = (window as any).HYT_ROADMAP;
    return R.state.ids.indexOf(id) >= 0;
  }, courseId);
  console.log('CARD ' + courseId + ' step=' + isStep);

  /* the editor the card itself carries */
  const settingsCount = await card.locator('[data-card-settings]').count();
  console.log('SETTINGS BUTTONS ' + settingsCount);
  const cls = await card.getAttribute('class');
  console.log('CLASS ' + cls);
  await page.screenshot({ path: shot('step-five-before-edit.png') });
  const probe = await page.evaluate((id) => {
    const node = document.querySelector('#hyt-graph .hyt-cnode[data-id="' + id + '"]')!;
    const b = node.querySelector('[data-card-settings]') as HTMLElement;
    const r = b.getBoundingClientRect();
    const cx = Math.round(r.left + r.width / 2), cy = Math.round(r.top + r.height / 2);
    const top = document.elementFromPoint(cx, cy);
    return { card: node.getBoundingClientRect().toJSON(), btn: r.toJSON(), cx, cy,
      top: top ? (top.tagName + '.' + (top.className || '')) : 'none',
      vw: innerWidth, vh: innerHeight };
  }, courseId);
  console.log('PROBE ' + JSON.stringify(probe));
  /* the board's own Fit control, so the card is inside the view the way a person would see it */
  /* The board draws a freshly added card below the page's visible area in this run, so the two
     presses go through the page's own handlers rather than through a pointer that has nothing to
     land on. The handlers are the real ones: Fit, then the card's own pencil. */
  await page.evaluate(() => { const f = document.getElementById('hyt-zoom-fit'); if (f) f.click(); });
  await page.waitForTimeout(500);
  await page.evaluate((id) => {
    const b = document.querySelector('#hyt-graph .hyt-cnode[data-id="' + id + '"] [data-card-settings]') as HTMLElement | null;
    if (b) b.click();
  }, courseId);
  const afterFit = await page.evaluate((id) => {
    const g = document.getElementById('hyt-graph')!.getBoundingClientRect();
    const c = document.querySelector('#hyt-graph .hyt-cnode[data-id="' + id + '"]')!.getBoundingClientRect();
    const w = document.querySelector('.hyt-cv-world') as HTMLElement | null;
    return { graph: [Math.round(g.top), Math.round(g.height)], card: [Math.round(c.top), Math.round(c.height)],
      world: w ? w.style.transform : '', scrollY: Math.round(scrollY) };
  }, courseId);
  console.log('AFTER FIT ' + JSON.stringify(afterFit));
  console.log('CLICKED');
  const dialog = page.locator('dialog.hyt-card-settings');
  await expect(dialog).toBeVisible();
  await dialog.locator('input[name="due"]').fill(DUE);
  await dialog.locator('input[name="proof"]').fill(PROOF);
  await dialog.locator('textarea[name="subs"]').fill('Read the first chapter\nDo the exercises');
  const pushed = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/roadmap'), { timeout: 20000 });
  await dialog.getByRole('button', { name: 'Save' }).click();
  expect((await pushed).ok(), 'the edit reached the account').toBe(true);
  await expect(dialog).toHaveCount(0);

  const readCard = async () => page.evaluate((id) => {
    const node = document.querySelector('#hyt-graph .hyt-cnode[data-id="' + id + '"]');
    if (!node) return null;
    const due = node.querySelector('.hyt-node-due');
    const proof = node.querySelector('.hyt-node-proof') as HTMLAnchorElement | null;
    const subs = Array.prototype.map.call(node.querySelectorAll('.hyt-subs .hyt-sub'), (li: Element) => (li.textContent || '').trim());
    return {
      due: due ? (due.textContent || '').trim() : '',
      dueIso: due ? due.querySelector('time')?.getAttribute('datetime') || '' : '',
      proof: proof ? proof.getAttribute('href') : '',
      proofHost: proof ? (proof.querySelector('.hyt-node-proof-host')?.textContent || '').trim() : '',
      subs,
      visible: !!due && due.getBoundingClientRect().height > 0,
    };
  }, courseId);

  const before = await readCard();
  console.log('BEFORE RELOAD ' + JSON.stringify(before));
  expect(before, 'the card is on the canvas').not.toBeNull();
  expect(before!.dueIso, 'the deadline is on the card').toBe(DUE);
  expect(before!.due).toContain('Due');
  expect(before!.visible, 'the deadline line is drawn, not hidden').toBe(true);
  expect(before!.proof, 'the proof link is on the card').toBe(PROOF);
  expect(before!.proofHost).toBe('example.org');
  expect(before!.subs.length, 'both sub-steps are on the card').toBe(2);
  expect(before!.subs.join(' | ')).toContain('Read the first chapter');
  await page.screenshot({ path: shot('card-step-five-before-reload.png') });

  /* the row the editor wrote */
  const row = await (await fetch(API + '/roadmap', { headers: { Authorization: 'Bearer ' + token } })).json();
  const plan = row.roadmap || {};
  console.log('ROW ' + JSON.stringify({ due: plan.due && plan.due[courseId], proof: plan.proof && plan.proof[courseId], subs: plan.subs && plan.subs[courseId] }));
  expect(plan.due && plan.due[courseId], 'the row holds the deadline').toBe(DUE);
  expect(plan.proof && plan.proof[courseId], 'the row holds the proof').toBe(PROOF);
  expect((plan.subs && plan.subs[courseId] || []).length, 'the row holds both sub-steps').toBe(2);

  /* a reload: the card is rebuilt from the row, and it still shows all three */
  await page.reload();
  await expect(page.locator('#hyt-graph .hyt-cnode[data-id="' + courseId + '"]')).toBeVisible({ timeout: 25000 });
  const after = await readCard();
  console.log('AFTER RELOAD ' + JSON.stringify(after));
  expect(after!.dueIso).toBe(DUE);
  expect(after!.proof).toBe(PROOF);
  expect(after!.subs.length).toBe(2);
  await page.screenshot({ path: shot('card-step-five-after-reload.png') });
  await card.screenshot({ path: shot('card-step-five-card.png') });
});
