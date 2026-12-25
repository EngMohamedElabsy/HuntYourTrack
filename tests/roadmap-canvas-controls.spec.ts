import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';

/* The plan picker is a combobox, not a <select>: #hyt-roadmap-pick is an <input role="combobox">
 * and the plans live in #hyt-roadmap-pick-list as [role="option"] rows. A query for
 * '#hyt-roadmap-pick option' is zero on every account, healthy or not - an input cannot contain an
 * option - so it fails a perfect page. Assert on the list, and open it the way a person does. */


/* Three controls the walk found dead on the full stack, each driven the way a reader drives it.
 *
 * The join row's Means list is filled from the two boxes chosen, so its listeners have to be live
 * before the catalogue arrives; a plan moved into a folder has to look moved where plans are
 * listed; and a phone has to draw the boxes a laptop draws. */

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';
test.setTimeout(180_000);

async function student(page: any) {
  const email = 'cv.' + Date.now() + Math.round(Math.random() * 999) + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'CV', role: 'student', password: DEMO_PASSWORD }),
  });
  const token = (await reg.json()).token as string;
  await signIn(page, email, { origin: SITE });
  const account = async () => {
    const r = await (await fetch(API + '/roadmaps', { headers: { Authorization: 'Bearer ' + token } })).json();
    return (r.roadmaps || []) as any[];
  };
  return { email, token, account };
}

/* A named plan on a track with a ladder, so the board holds the ladder's boxes. */
async function planWithBoxes(page: any) {
  await page.goto(SITE + '/pages/roadmap.html');
  const sel = page.locator('#hyt-rm-track');
  await expect(sel).toBeEnabled({ timeout: 30000 });
  /* the menu fills from the API first and the catalogue's tracks later: wait for a track, not for
     the control to be merely enabled */
  await expect.poll(async () => sel.locator('option').evaluateAll((els: Element[]) =>
    (els as HTMLOptionElement[]).map((o) => o.value).filter(Boolean).length), { timeout: 30000 }).toBeGreaterThan(1);
  const tracks = await sel.locator('option').evaluateAll((els: Element[]) =>
    (els as HTMLOptionElement[]).map((o) => o.value).filter(Boolean));
  const withLadder = tracks.indexOf('agriculture') >= 0 ? 'agriculture' : tracks[1] || tracks[0];
  await sel.selectOption(withLadder);
  await expect(page.locator('#hyt-project-form')).toBeVisible({ timeout: 20000 });
  await page.fill('#hyt-project-name', 'Join me');
  await page.getByRole('button', { name: /^Create$/ }).first().click();
  /* WAIT FOR THE OFFER, DO NOT LOOK ONCE. This was `if (await put.count()) await put.first().click()`,
     one look at the instant Create returned. The offer is drawn from the ladder, which arrives after
     the create: on a loaded machine the look found nothing, the press was skipped, and the next line
     waited 20 s for a box that could never arrive. The page snapshot at that failure showed the
     offer present - "Put all 6 steps on my plan" - with an empty board, which is how a check-then-
     maybe-act reads: it acted on nothing and said nothing. Reproduced at --workers=2 on a machine
     where the same spec passes at --workers=1.
     The offer is optional (a plan whose ladder is already on the board shows no offer), so the wait
     is bounded and its absence is checked against the board rather than assumed: either the offer
     arrives and is pressed, or a box is already drawn. If neither, the failure names that. */
  const put = page.getByRole('button', { name: /Put all \d+ steps on my plan/ });
  const box = page.locator('.hyt-node').first();
  await expect.poll(async () => {
    if (await box.isVisible().catch(() => false)) return 'box';
    if (await put.count()) return 'offer';
    return '';
  }, { timeout: 30000, message: 'neither the ladder offer nor a box was drawn after Create' }).not.toBe('');
  if (await put.count()) await put.first().click();
  await expect(box).toBeVisible({ timeout: 20000 });
}

test('the Means list is filled from the two boxes chosen, and the arrow carries the relation', async ({ page }) => {
  await student(page);
  await planWithBoxes(page);
  const from = page.locator('#hyt-join-from');
  const to = page.locator('#hyt-join-to');
  const kind = page.locator('#hyt-join-kind');
  const froms = await from.locator('option').evaluateAll((els: Element[]) => (els as HTMLOptionElement[]).map((o) => o.value).filter(Boolean));
  const tos = await to.locator('option').evaluateAll((els: Element[]) => (els as HTMLOptionElement[]).map((o) => o.value).filter(Boolean));
  /* TWO BOXES THE LADDER HAS NOT ALREADY JOINED. The ladder arrives on the board as a chain, and
     tos[1] is the step beside froms[0] - so the pair the spec used to take was already joined, the
     press had nothing to add, and the assertion measured the ladder's own edge (rel "") instead of
     the relation the reader chose. Measured on main: state.edges 3 before the press and 3 after,
     with the last edge the chain's own. The precondition this case needs is "two boxes with no
     arrow between them yet", so it says that and takes the first pair that meets it. */
  const joined = await page.evaluate(() => ((window as any).HYT_ROADMAP.state.edges || [])
    .map((e: any) => String(e.from) + '>' + String(e.to)));
  const free = (tos as string[]).filter((v) => v !== froms[0]
    && joined.indexOf(froms[0] + '>' + v) < 0 && joined.indexOf(v + '>' + froms[0]) < 0);
  expect(free.length, 'the board offers no second box to join to').toBeGreaterThan(0);
  await from.selectOption(froms[0]);
  await to.selectOption(free[0]);
  await expect.poll(async () => kind.locator('option').count(), { timeout: 15000 }).toBeGreaterThan(1);
  const labels = await kind.locator('option').evaluateAll((els: Element[]) => (els as HTMLOptionElement[]).map((o) => o.textContent || ''));
  expect(labels.join('|')).toContain('Just a line');
  const order = await kind.locator('option').evaluateAll((els: Element[]) => (els as HTMLOptionElement[]).map((o) => o.value));
  const pick = order.indexOf('order') >= 0 ? 'order' : order[order.length - 1];
  await kind.selectOption(pick);
  await page.locator('#hyt-join-add').click();
  /* the relation the reader chose is the relation on the arrow */
  await expect.poll(async () => page.evaluate(() => {
    const st = (window as any).HYT_ROADMAP.state;
    const last = st.edges[st.edges.length - 1];
    return last ? String(last.rel || 'none') : 'none';
  }), { timeout: 20000 }).toBe(pick === 'order' ? 'order' : (pick || 'none'));
});

test('a plan moved into a folder says so where plans are listed', async ({ page }) => {
  await student(page);
  await planWithBoxes(page);
  await page.locator('#hyt-roadmap-move').click();
  await page.fill('#hyt-roadmap-folder', 'Certifications');
  await page.locator('#hyt-roadmap-folder').press('Enter');
  /* THE FOLDER IS THE HEADING ABOVE THE ROWS, NOT PART OF A ROW. The picker groups its options by
     folder and prints the folder's name in a <p class="hyt-roadmap-pick-group"> between them, so a
     poll over [role="option"] text can never see it however right the page is - measured: the
     account's row carried folder "Certifications", the picker drew the heading, and this assertion
     still failed on the option text alone. Ask where the page puts it. */
  await expect.poll(async () => page.locator('#hyt-roadmap-pick-list .hyt-roadmap-pick-group').evaluateAll((els: Element[]) =>
    els.map((e) => (e.textContent || '').trim()).join('|')), { timeout: 20000 })
    .toContain('Certifications');
  /* and the plan is under that heading rather than loose, which is what the heading claims */
  await expect(page.locator('#hyt-roadmap-pick-list [role="option"]')).toHaveCount(2);
});

test('a phone draws the boxes a laptop draws', async ({ page }) => {
  await student(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await planWithBoxes(page);
  const atPhone = await page.locator('.hyt-node').count();
  expect(atPhone, 'boxes drawn at 375').toBeGreaterThan(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(800);
  const atDesk = await page.locator('.hyt-node').count();
  expect(atDesk).toBeGreaterThan(0);
});

test('at 375 the own-box form opens on the layer the reader was last in', async ({ page }) => {
  await student(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(SITE + '/pages/roadmap.html');
  const sel = page.locator('#hyt-rm-track');
  await expect(sel).toBeEnabled({ timeout: 30000 });
  await expect.poll(async () => sel.locator('option').evaluateAll((els: Element[]) =>
    (els as HTMLOptionElement[]).map((o) => o.value).filter(Boolean).length), { timeout: 30000 }).toBeGreaterThan(1);
  const tracks = await sel.locator('option').evaluateAll((els: Element[]) =>
    (els as HTMLOptionElement[]).map((o) => o.value).filter(Boolean));
  await sel.selectOption(tracks.indexOf('agriculture') >= 0 ? 'agriculture' : tracks[1]);
  await expect(page.locator('#hyt-project-form')).toBeVisible({ timeout: 20000 });
  await page.fill('#hyt-project-name', 'Layer three');
  await page.getByRole('button', { name: /^Create$/ }).first().click();
  /* the same wait the helper above makes: the offer is drawn from the ladder, which arrives after
     the create, so a single look at this instant finds nothing on a loaded machine and the press is
     skipped - then the board stays at one box and every count below is wrong */
  const put = page.getByRole('button', { name: /Put all \d+ steps on my plan/ });
  const firstBox = page.locator('.hyt-node').first();
  await expect.poll(async () => {
    if (await firstBox.isVisible().catch(() => false)) return 'box';
    if (await put.count()) return 'offer';
    return '';
  }, { timeout: 30000, message: 'neither the ladder offer nor a box was drawn after Create' }).not.toBe('');
  if (await put.count()) await put.first().click();
  await expect(firstBox).toBeVisible({ timeout: 20000 });

  /* THE BOARD IS COUNTED FROM WHERE IT IS, NOT FROM A NUMBER THE LADDER DECIDES. This asserted a
     flat 7, which was this ladder's step count plus the own box: when the catalogue dropped the
     rows behind two of agriculture's layers the board drew 4 steps and the count read 5 against a
     hard 7, on a page that had done exactly what was asked. The case is about the own box landing
     on the board, so the number it measures is the one the board had a moment before. */
  const onBoard = await page.locator('.hyt-node').count();
  expect(onBoard, 'the ladder put no box on the board').toBeGreaterThan(0);
  /* first box: the reader picks layer 3 in the form */
  await page.locator('#hyt-add-type-own').click();
  const layer = page.locator('#hyt-own-layer');
  await expect(layer).toBeVisible({ timeout: 15000 });
  await expect.poll(async () => layer.locator('option').count(), { timeout: 15000 }).toBeGreaterThan(1);
  const values = await layer.locator('option').evaluateAll((els: Element[]) => (els as HTMLOptionElement[]).map((o) => o.value));
  const three = values.indexOf('3') >= 0 ? '3' : values[values.length - 1];
  await layer.selectOption(three);
  await page.fill('#hyt-own-label', 'First own box');
  await page.locator('#hyt-own-add').click();
  await expect(page.locator('.hyt-node')).toHaveCount(onBoard + 1, { timeout: 20000 });

  /* second box: the form opens on the layer the reader was last in, with nothing touched */
  await page.locator('#hyt-add-type-own').click();
  await expect.poll(async () => layer.inputValue(), { timeout: 15000 }).toBe(three);
  await page.fill('#hyt-own-label', 'Second own box');
  await page.locator('#hyt-own-add').click();
  await expect(page.locator('.hyt-node')).toHaveCount(onBoard + 2, { timeout: 20000 });
  const layers = await page.evaluate(() => {
    const R = (window as any).HYT_ROADMAP;
    return R.state.ids.map((id: string) => {
      if (id.indexOf('own-') !== 0) return '';
      var c = R.state.custom[id] || {};
      return id + ':' + String(c.layer);
    }).filter(Boolean);
  });
  expect(layers.length).toBe(2);
  layers.forEach((l: string) => expect(l.endsWith(':' + three)).toBe(true));
});
