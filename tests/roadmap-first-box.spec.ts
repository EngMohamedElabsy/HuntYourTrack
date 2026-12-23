import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';
import { namePlanIfAsked } from './support/roadmap-plan';

/* Item 11 of his list, and the testing lane's finding: on an empty board "Add your first box"
 * produced no request, no row and no node. The path a new student takes first has to actually
 * create something. This presses it the way a person does - the button, then the title, then Add
 * box - and reads back the request, the account's row and the card on the canvas. */

const SITE = process.env.ROADMAP_FIRST_BOX_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';

test.setTimeout(90_000);

test('the first box is created from the empty board: press, request, row, card', async ({ page }) => {
  const email = 'firstbox.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'First Box Student', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  const token = (await reg.json()).token as string;

  /* the account really holds nothing, which is the state the testing lane was in */
  const empty = await fetch(API + '/roadmap', { headers: { Authorization: 'Bearer ' + token } });
  expect((await empty.json()).empty, 'the account starts with no plan').toBe(true);

  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');

  const cta = page.getByRole('button', { name: 'Add your first box' });
  await expect(cta).toBeVisible({ timeout: 25000 });
  await cta.click();

  /* the control that creates is on screen, and the cursor is in the box that names the box */
  const label = page.locator('#hyt-own-label');
  await expect(label).toBeVisible();
  await expect(label).toBeFocused();
  await label.fill('Built a booking page for a local shop');
  await page.locator('#hyt-own-add').click();
  /* The plan has no name, so the box is held on the page and the naming form opens: the write the
     box needs is the one Create makes, under a name a person typed rather than a slug this test
     would have to guess. The waiter is armed before Create is pressed. */
  const pushed = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/roadmap'), { timeout: 20000 });
  expect(await namePlanIfAsked(page, 'First Roadmap'), 'the empty plan asked for a name').toBe(true);
  const res = await pushed;
  expect(res.ok(), 'the save reached the account').toBe(true);

  /* a card on the canvas, and the row on the account */
  await expect.poll(async () => page.locator('#hyt-graph .hyt-cnode').count(), { timeout: 15000 }).toBe(1);
  await expect(page.locator('#hyt-graph')).toContainText('Built a booking page for a local shop');
  const saved = await (await fetch(API + '/roadmap', { headers: { Authorization: 'Bearer ' + token } })).json();
  expect(saved.roadmap && saved.roadmap.ids.length, 'the plan holds the box').toBe(1);
  await page.screenshot({ path: shot('first-box-created.png') });

  /* and it is still there after a reload: a box that vanishes is not a box */
  await page.reload();
  await expect.poll(async () => page.locator('#hyt-graph .hyt-cnode').count(), { timeout: 25000 }).toBe(1);
});
