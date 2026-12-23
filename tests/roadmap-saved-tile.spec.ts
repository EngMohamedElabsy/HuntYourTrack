import { test, expect } from '@playwright/test';
import { namePlanIfAsked } from './support/roadmap-plan';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';

/* The header strip's "Saved" tile said "Nothing saved" after a save that had reached the account.
 * The tile is drawn from where the page thinks the plan lives, and that answer changed when the
 * PUT came back - but nothing told the strip to draw again, so it kept the answer from before the
 * save. Proved in one session, the way the box itself was proved: save, read the tile, read the
 * row. */

const SITE = process.env.ROADMAP_SAVED_TILE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';

test.setTimeout(90_000);

test('after a box is saved the header says where the plan is, and the row agrees', async ({ page }) => {
  const email = 'savedtile.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Saved Tile Student', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  const token = (await reg.json()).token as string;

  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');

  const kept = page.locator('#sf-figures [data-figure="kept"] .hyt-kpi-value');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });
  /* before the save the tile is whatever the empty read left it as; the fault this holds is the
     one after the save, so that is what is asserted below */
  const beforeSave = (await kept.textContent()) || '';

  await page.getByRole('button', { name: 'Add your first box' }).click();
  await page.locator('#hyt-own-label').fill('Saved tile check');
  await page.locator('#hyt-own-add').click();
  /* a plan with no name is not written: the box is held and the naming form opens, and the write
     this case is about is the one Create makes. The waiter is armed before Create is pressed. */
  const pushed = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/roadmap'), { timeout: 20000 });
  expect(await namePlanIfAsked(page, 'Saved tile plan'), 'the empty plan asked for a name').toBe(true);
  expect((await pushed).ok(), 'the save reached the account').toBe(true);

  /* the tile now says the plan is on the account, and the row the PUT wrote is there */
  await expect(kept).toContainText('On your account', { timeout: 15000 });
  expect(beforeSave, 'the tile changed when the plan reached the account').not.toContain('On your account');
  const row = await (await fetch(API + '/roadmap', { headers: { Authorization: 'Bearer ' + token } })).json();
  expect(row.empty, 'the account holds the plan the tile is describing').toBeFalsy();
  expect(row.roadmap.ids.length).toBe(1);
  await page.screenshot({ path: shot('saved-tile-after-save.png') });
});
