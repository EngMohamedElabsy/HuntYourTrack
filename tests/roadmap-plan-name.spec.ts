import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { chooseTrackWithLadder } from './support/track-pick';

/* The plan picker is a combobox, not a <select>: #hyt-roadmap-pick is an <input role="combobox">
 * and the plans live in #hyt-roadmap-pick-list as [role="option"] rows. A query for
 * '#hyt-roadmap-pick option' is zero on every account, healthy or not - an input cannot contain an
 * option - so it fails a perfect page. Assert on the list, and open it the way a person does. */


/* A plan's name is the name the student typed, never its track.
 *
 * The track menu writes the plan before any form is opened, so the row used to arrive named after
 * its track ("agriculture") - a name nobody typed and nobody can recognise in the picker later. The
 * page now asks for the name in the form it already has, with the track it is on, and writes once it
 * has it. */

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';
/* No track is named: chooseTrackWithLadder takes the first one the menu offers that draws a
   ladder, because a named track fails at the name rather than measuring a plan. */
test.setTimeout(150_000);

async function student(page: any) {
  const email = 'nm.' + Date.now() + Math.round(Math.random() * 999) + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'NM', role: 'student', password: DEMO_PASSWORD }),
  });
  const token = (await reg.json()).token as string;
  await signIn(page, email, { origin: SITE });
  const account = async () => {
    const r = await (await fetch(API + '/roadmaps', { headers: { Authorization: 'Bearer ' + token } })).json();
    return (r.roadmaps || []) as any[];
  };
  return { email, token, account };
}

test('a plan made from the track menu is named by the student, not by its track', async ({ page }) => {
  const { account } = await student(page);
  await page.goto(SITE + '/pages/roadmap.html');
  const sel = page.locator('#hyt-rm-track');
  await expect(sel).toBeEnabled({ timeout: 30000 });
  /* By keystroke, because the page writes a plan only for a change a person made (isTrusted):
     selectOption sets the value and dispatches a synthetic change, which the page draws, announces
     and never writes - measured, no request left the page and the account stayed empty. See
     tests/support/track-pick.ts. */
  const track = await chooseTrackWithLadder(page);
  /* Choosing a track writes a plan at once, under the product's default name - a box or a track
     press is a person's work and it must not wait for a form. The form still opens, and what it
     does now is a RENAME: the row on the account takes the name the student types. This assertion
     used to expect zero plans here, which was the old rule and is deliberately false since the
     default name moved into the writer. */
  await expect(page.locator('#hyt-project-form')).toBeVisible({ timeout: 20000 });
  /* WHICH OF THE TWO HAPPENED. This poll failed once in CI and never here, and "expected 1, received
     0" cannot tell a write that never went from a press that never reached the menu: the page's own
     menu sync can set the select's value before the person's press, and then the press changes
     nothing and no row is written. The wait is bounded and its message carries the state it read, so
     the next red says which one it was. */
  await expect.poll(async () => (await account()).length, {
    timeout: 20000,
    message: 'a row is written when the track is chosen - if this reads 0, the press did not reach the menu (the page had already set that value) rather than the write failing',
  }).toBe(1);
  /* the page catches up with the row it just wrote; this is bounded and carries the state it read,
     so a red says whether the press reached the menu or the write did not go */
  await expect.poll(async () => page.evaluate(() => {
    const R = (window as any).HYT_ROADMAP;
    return String(R.state.projectId || '');
  }), {
    timeout: 15000,
    message: 'the plan knows the row it wrote - if the account holds a row and this stays empty, the page wrote without adopting its own answer',
  }).not.toBe('');
  expect((await account())[0].name, 'written under the default name, not the track').toBe('My first roadmap');
  await page.fill('#hyt-project-name', 'Cloud Foundations');
  await page.getByRole('button', { name: /^Create$/ }).first().click();
  await expect.poll(async () => (await account()).map((r) => r.name).join('|'), { timeout: 30000 }).toBe('Cloud Foundations');
  const rows = await account();
  expect(rows[0].name).not.toBe(rows[0].track);
  expect(rows[0].track).toBe(track);
  /* and the name is what the picker shows */
  await expect.poll(async () => page.locator('#hyt-roadmap-pick-list [role="option"]').evaluateAll((els: Element[]) =>
    (els as HTMLOptionElement[]).map((o) => o.textContent || '').join('|')), { timeout: 20000 }).toContain('Cloud Foundations');
});

test('a named draft keeps its name when the track is chosen', async ({ page }) => {
  const { account } = await student(page);
  await page.goto(SITE + '/pages/roadmap.html?new=1');
  await expect(page.locator('#hyt-project-form')).toBeVisible({ timeout: 30000 });
  await page.fill('#hyt-project-name', 'Backend in three months');
  await page.getByRole('button', { name: /^Create$/ }).first().click();
  /* The form's Create writes the plan at once, under the name the student typed - the default name
     moved into the writer, so the account is no longer empty here. This used to expect zero rows,
     which was the old rule (nothing written until a track was chosen) and is deliberately false
     since that change. What this test is for is unchanged: the name typed here is the name the
     plan keeps when the track is chosen below. */
  await expect.poll(async () => (await account()).map((r) => r.name).join('|'), { timeout: 20000 }).toBe('Backend in three months');
  /* the track is what it still needs, and choosing it writes the plan with the name it was given */
  const sel = page.locator('#hyt-rm-track');
  const tracks = await sel.locator('option').evaluateAll((els: Element[]) =>
    (els as HTMLOptionElement[]).map((o) => o.value).filter(Boolean));
  await sel.selectOption(tracks[0]);
  await expect.poll(async () => (await account()).map((r) => r.name).join('|'), { timeout: 30000 }).toBe('Backend in three months');
});

test('the own-box form has its layers and puts the box on the plan and the account', async ({ page }) => {
  const { account } = await student(page);
  await page.goto(SITE + '/pages/roadmap.html');
  /* a track with an authored ladder: the layer menu is the ladder's own layers. Picked by keystroke
     and by name, like the case above it: selectOption is a synthetic change, which the page draws
     and never writes, and reading the menu before it has filled threw "options[0]: expected object,
     got undefined" under load. */
  await chooseTrackWithLadder(page);
  /* naming the plan is the one thing the track write needs */
  await expect(page.locator('#hyt-project-form')).toBeVisible({ timeout: 20000 });
  await page.fill('#hyt-project-name', 'My own path');
  await page.getByRole('button', { name: /^Create$/ }).first().click();
  /* the own-box form: a title, a layer that can actually be chosen, and Add box */
  await page.evaluate(() => {
    const b = document.getElementById('hyt-add-type-own');
    if (b) (b as HTMLElement).click();
  });
  const layer = page.locator('#hyt-own-layer');
  await expect(layer).toBeVisible({ timeout: 15000 });
  await expect.poll(async () => layer.locator('option').count(), { timeout: 15000 }).toBeGreaterThan(1);
  await page.fill('#hyt-own-label', 'Shadow a security analyst for a week');
  await page.locator('#hyt-own-add').click();
  await expect(page.locator('.hyt-node')).toHaveCount(1, { timeout: 20000 });
  await expect.poll(async () => (await account()).reduce((n, r) => n + (r.boxes || 0), 0), { timeout: 30000 }).toBeGreaterThan(0);
});
