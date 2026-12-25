import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';

const API = LITE_ORIGIN + '/api/v1';

/* A LATE ANSWER MUST NOT REPLACE A LOCAL WRITE.
 *
 * The page reads its plan from the account while the reader can already work on the canvas, and it
 * adopts the answer when it arrives. Every adoption site in js/roadmap-graph.js does that with
 * `state = incoming`, and none of them asks whether the person wrote something in between. Three
 * separate faults tonight came out of that one shape: a box added while the page was opening, a
 * name typed before the read landed, and a create that wiped a board.
 *
 * This holds the read open, writes on the canvas, then releases the read, and asserts the write
 * survives. It is written against the page's behaviour, not against any one call site, so it covers
 * the sites that have no failing test of their own. */

test('a plan read that lands after the reader has written does not replace what they wrote', async ({ page }) => {
  test.setTimeout(180_000);
  const email = 'adopt.' + Date.now() + '@example.com';
  await fetch(API + '/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Adopt One', role: 'student', password: DEMO_PASSWORD }) });
  await signIn(page, email, { origin: LITE_ORIGIN });

  /* the read is held here until the test lets it go */
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  /* THE ANSWER IS TAKEN NOW AND HANDED OVER LATER. This case used to await before route.continue(),
     which releases the request itself: the server answered after the box was written and the body it
     returned already carried it, so the case was green whether or not a guard existed. Fetching the
     answer first and fulfilling it after the release is the only shape that puts a stale body on the
     page after a local write. */
  let heldOnce = false;
  await page.route('**/api/v1/roadmap?*', async (route) => {
    if (heldOnce) return route.continue();
    heldOnce = true;
    const answer = await route.fetch();
    await held;
    return route.fulfill({ response: answer });
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(LITE_ORIGIN + '/pages/roadmap.html');
  await page.waitForFunction(() => !!(window as any).HYT_ROADMAP, null, { timeout: 60000 });
  await page.waitForFunction(() => !!(window as any).HYT_CATALOG && (window as any).HYT_CATALOG.getAllCourses().length > 0, null, { timeout: 60000 });

  /* the reader works while the read is still out */
  await page.locator('#hyt-rm-q').click();
  await page.locator('#hyt-rm-q').type('python', { delay: 30 });
  const hit = page.locator('#hyt-rm-results .hyt-rm-hit').first();
  await hit.waitFor({ state: 'visible', timeout: 25000 });
  await hit.click();
  await page.locator('.hyt-node').first().waitFor({ state: 'visible', timeout: 20000 });
  const wrote = await page.evaluate(() => {
    const R = (window as any).HYT_ROADMAP;
    return { ids: R.state.ids.length, nodes: document.querySelectorAll('.hyt-node').length };
  });
  expect(wrote.ids, 'the box the reader added is on the board before the answer lands').toBeGreaterThan(0);

  /* now the answer arrives */
  release();
  await page.waitForTimeout(4000);
  const after = await page.evaluate(() => {
    const R = (window as any).HYT_ROADMAP;
    return { ids: R.state.ids.length, nodes: document.querySelectorAll('.hyt-node').length };
  });
  expect(after.ids, 'the box survives the answer that was already out when it was added').toBe(wrote.ids);
  expect(after.nodes).toBe(wrote.nodes);
});

/* The same race at the picker: a reader presses one of their roadmaps, and the read that opens it
 * is still out when they start working. This site is openProject, which does `state = incoming`
 * with nothing asked in between - the reference case above passes only because the boot read is
 * guarded, and openProject is not. */

test('a project read from the picker that lands after the reader has written does not replace what they wrote', async ({ page }) => {
  test.setTimeout(180_000);
  const email = 'adopt.pick.' + Date.now() + '@example.com';
  await fetch(API + '/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Adopt Pick', role: 'student', password: DEMO_PASSWORD }) });
  await signIn(page, email, { origin: LITE_ORIGIN });

  /* a roadmap on the account, so the picker has a row to press */
  const made = await page.evaluate(async () => {
    const base = (window as any).HYT_API_CONFIG.baseUrl;
    const token = sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token');
    const res = await fetch(base + '/roadmap/projects', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ name: 'Picker target', track: '', roadmap: { ids: [], pos: {}, edges: [], notes: {}, custom: {}, layers: 1, layout: 'canvas', track: '' } }),
    });
    const body = await res.json();
    return String((body && body.project && body.project.projectId) || '');
  });
  expect(made, 'the account holds a roadmap for the picker to open').not.toBe('');

  /* the read that opens it is held here until the test lets it go */
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  /* THE ANSWER IS TAKEN NOW AND HANDED OVER LATER. Holding the route and then continuing it
     releases the request itself, so the server answers after the write and the body already holds
     the new box - a race that cannot lose. The answer is fetched first, held, and then fulfilled,
     which is the only shape that puts a stale body on the page after a local write. */
  let gated = 0;
  await page.route(/\/api\/v1\/roadmap\/projects\/[^/]+$/, async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const answer = await route.fetch();
    gated += 1;
    await held;
    return route.fulfill({ response: answer });
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(LITE_ORIGIN + '/pages/roadmap.html');
  await page.waitForFunction(() => !!(window as any).HYT_ROADMAP, null, { timeout: 60000 });
  await page.waitForFunction(() => !!(window as any).HYT_CATALOG && (window as any).HYT_CATALOG.getAllCourses().length > 0, null, { timeout: 60000 });

  /* the reader presses their roadmap, and the read goes out and hangs */
  await page.locator('#hyt-roadmap-pick').click();
  const row = page.locator(`#hyt-roadmap-pick-list [data-pick="doc"][data-id="${made}"]`);
  await expect(row).toHaveCount(1, { timeout: 20000 });
  await row.click();

  /* and works while it is still out */
  await page.locator('#hyt-rm-q').click();
  await page.locator('#hyt-rm-q').type('python', { delay: 30 });
  const hit = page.locator('#hyt-rm-results .hyt-rm-hit').first();
  await hit.waitFor({ state: 'visible', timeout: 25000 });
  await hit.click();
  await page.locator('.hyt-node').first().waitFor({ state: 'visible', timeout: 20000 });
  const wrote = await page.evaluate(() => {
    const R = (window as any).HYT_ROADMAP;
    return { ids: R.state.ids.length, nodes: document.querySelectorAll('.hyt-node').length };
  });
  expect(wrote.ids, 'the box the reader added is on the board before the picker answer lands').toBeGreaterThan(0);

  release();
  await page.waitForTimeout(4000);
  const after = await page.evaluate(() => {
    const R = (window as any).HYT_ROADMAP;
    return { ids: R.state.ids.length, nodes: document.querySelectorAll('.hyt-node').length, projectId: R.state.projectId };
  });
  console.log('ADOPT-PICK gated=' + gated + ' wrote ' + JSON.stringify(wrote) + ' after ' + JSON.stringify(after));
  expect(after.ids, 'the box survives the picker answer that was already out when it was added').toBe(wrote.ids);
  expect(after.nodes).toBe(wrote.nodes);
});
