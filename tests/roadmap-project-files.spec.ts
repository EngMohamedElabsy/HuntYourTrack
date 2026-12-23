import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';

/* His 2:41 model: open documents, not a catalogue.
 *
 * The button beside "My plan" is the picker of plan files. Choosing one opens it into the plan, and
 * what is open behaves like a tab: several at once, each closable, and the row under the strip shows
 * what is OPEN rather than every file that exists. Close them all and the page is back on First
 * Roadmap, which is the state it starts in.
 *
 * Also held here: the sentence under the picker is about the read. It says "none" only when the
 * account answered and the answer was none - a failed read says so instead of claiming emptiness. */

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';

test.setTimeout(150_000);

const EMPTY = { ids: [], pos: {}, notes: {}, custom: {}, done: {}, placed: {}, cardText: {}, cards: [], nums: {}, seq: 0, edges: [], view: { x: 0, y: 0, k: 1 } };

test('the picker opens roadmap files as documents, and closing them all goes back to First Roadmap', async ({ page }) => {
  const email = 'docs.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'DC', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  const token = (await reg.json()).token as string;

  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });

  const trigger = page.locator('#hyt-roadmap-files');
  const panel = page.locator('#hyt-roadmap-menu');
  const docs = page.locator('#hyt-open-docs .hyt-doc');
  await expect(trigger).toBeVisible({ timeout: 30000 });
  await expect(trigger).toContainText('Roadmaps');

  /* an account with nothing on it says so - and only because the read answered */
  await trigger.click();
  await expect(page.locator('#hyt-roadmap-read')).toContainText('No roadmaps on your account yet', { timeout: 30000 });
  await expect(page.locator('#hyt-roadmap-menu .hyt-roadmap-entry')).toHaveCount(0);
  await expect(docs).toHaveCount(0);

  /* two files on the account, made through the API so this spec tests the documents */
  const track = await page.locator('#hyt-rm-track option').evaluateAll((els: Element[]) =>
    (els.map((e) => (e as HTMLOptionElement).value).filter(Boolean))[0]);
  const made: string[] = [];
  for (const name of ['Alpha plan', 'Beta plan']) {
    const res = await fetch(API + '/roadmap/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ name, track, roadmap: EMPTY }),
    });
    expect(res.ok, 'the roadmap was made').toBe(true);
    made.push(String((await res.json()).project.projectId));
  }
  await page.reload();
  await expect(trigger).toBeVisible({ timeout: 30000 });

  /* the picker holds the plan files; nothing is open yet, so the row is empty */
  await trigger.click();
  await expect(page.locator('#hyt-roadmap-menu .hyt-roadmap-entry')).toHaveCount(2, { timeout: 30000 });
  await expect(page.locator('#hyt-roadmap-read')).toHaveCount(0);

  /* the rows keep their places while the person works: opening a document saves it, and a list
     ordered by last activity reordered itself under the cursor - at a phone width the row moved
     between press and release and the press landed on whatever took its place */
  const order = () => page.locator('#hyt-roadmap-menu [data-open]').evaluateAll((els: Element[]) =>
    els.map((e) => e.getAttribute('data-open')));

  /* open one: it opens inside the plan, and it shows as an open document */
  await page.locator('#hyt-roadmap-menu .hyt-roadmap-entry[data-open="' + made[0] + '"]').click();
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(made[0]);
  /* it is open as a document, marked as the one you are in */
  const alphaTab = page.locator('#hyt-open-docs .hyt-doc:has([data-close="' + made[0] + '"])');
  await expect(alphaTab).toHaveCount(1, { timeout: 20000 });
  await expect(alphaTab).toHaveClass(/is-on/);
  await expect(alphaTab).toContainText('Alpha plan');
  await expect(panel).toBeHidden();

  /* open a second: both are open, and the one you are in is the one marked */
  await trigger.click();
  const afterFirst = await order();
  expect(afterFirst, 'the rows did not move when the first document was saved').toEqual([made[1], made[0]]);
  await page.locator('#hyt-roadmap-menu .hyt-roadmap-entry[data-open="' + made[1] + '"]').click();
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(made[1]);
  const betaTab = page.locator('#hyt-open-docs .hyt-doc:has([data-close="' + made[1] + '"])');
  await expect(betaTab).toHaveCount(1, { timeout: 20000 });
  await expect(alphaTab).toHaveCount(1);
  await expect(betaTab).toHaveClass(/is-on/);
  await page.screenshot({ path: shot('roadmap-docs-1280.png'), fullPage: false });

  /* close the one you are in: the other takes over, and it is still open */
  await page.locator('#hyt-open-docs [data-close="' + made[1] + '"]').click();
  await expect(betaTab).toHaveCount(0, { timeout: 20000 });
  /* the tab you are in was the one closed, so the page is now inside one of the tabs that are left -
     which of them is the row's business, and asserting a particular one made the spec depend on the
     order the documents happened to be opened in on that width */
  await expect.poll(async () => {
    const still = await page.locator('#hyt-open-docs [data-close]').evaluateAll((els: Element[]) =>
      els.map((e) => e.getAttribute('data-close')));
    const inside = await page.evaluate(() => (window as any).HYT_ROADMAP.projectId());
    return still.length > 0 && still.indexOf(inside) >= 0;
  }, { timeout: 30000 }).toBe(true);

  /* close every tab that is left: back to First Roadmap, which is where the page started */
  for (let i = 0; i < 8 && await page.locator('#hyt-open-docs .hyt-doc').count(); i++) {
    await page.locator('#hyt-open-docs .hyt-doc-close').first().click();
    await page.waitForTimeout(400);
  }
  await expect(docs).toHaveCount(0, { timeout: 20000 });
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe('');
  /* the plan and its tools are still the page you are on */
  await expect(page.locator('#hyt-graph')).toBeVisible();
  await expect(page.locator('#hyt-tidy')).toBeVisible();

  /* the same shape on a phone */
  await trigger.click();
  await page.locator('#hyt-roadmap-menu .hyt-roadmap-entry[data-open="' + made[1] + '"]').click();
  await expect(page.locator('#hyt-open-docs .hyt-doc:has([data-close="' + made[1] + '"])')).toHaveCount(1, { timeout: 20000 });
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.locator('#hyt-open-docs .hyt-doc')).toHaveCount(1, { timeout: 20000 });
  await page.screenshot({ path: shot('roadmap-docs-375.png'), fullPage: false });
});

test('a failed read says so instead of claiming the account is empty', async ({ page }) => {
  const email = 'docsfail.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'DF', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  await signIn(page, email, { origin: SITE });

  /* the read is refused: no backend behind this origin, which is the github.io case */
  await page.route('**/api/v1/roadmaps', (route) => route.fulfill({ status: 500, body: 'nope' }));
  await page.goto(SITE + '/pages/roadmap.html');
  await page.locator('#hyt-roadmap-files').click();
  const said = page.locator('#hyt-roadmap-read');
  await expect(said).toContainText('could not be read', { timeout: 30000 });
  await expect(said).not.toContainText('No roadmaps on your account yet');
});

test('a roadmap in a folder and one outside it sit in the same picker, with the open one marked', async ({ page }) => {
  const email = 'folders.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'FD', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  const token = (await reg.json()).token as string;
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });
  const track = await page.locator('#hyt-rm-track option').evaluateAll((els: Element[]) =>
    (els.map((e) => (e as HTMLOptionElement).value).filter(Boolean))[0]);

  const made: Record<string, string> = {};
  for (const [name, folder] of [['Filed plan', 'Spring'], ['Loose plan', '']] as [string, string][]) {
    const res = await fetch(API + '/roadmap/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ name, track, folder, roadmap: EMPTY }),
    });
    expect(res.ok, 'the roadmap was made').toBe(true);
    made[name] = String((await res.json()).project.projectId);
  }

  await page.reload();
  const trigger = page.locator('#hyt-roadmap-files');
  await expect(trigger).toBeVisible({ timeout: 30000 });
  await trigger.click();

  /* the folder holds one roadmap, the other stands on its own, and both are the same kind of row */
  const folder = page.locator('#hyt-roadmap-menu .hyt-folder', { hasText: 'Spring' });
  await expect(folder).toHaveCount(1, { timeout: 30000 });
  await expect(folder.locator('.hyt-roadmap-entry-name')).toHaveText(['Filed plan']);
  const loose = page.locator('#hyt-roadmap-menu .hyt-folder-loose');
  await expect(loose.locator('.hyt-roadmap-entry-name')).toHaveText(['Loose plan']);

  /* open the filed one: it is marked where it sits, inside its folder */
  await folder.locator('.hyt-roadmap-entry').click();
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(made['Filed plan']);
  await trigger.click();
  await expect(page.locator('#hyt-roadmap-menu .hyt-folder', { hasText: 'Spring' }).locator('.hyt-roadmap-row.is-on')).toHaveCount(1);
  await expect(page.locator('#hyt-roadmap-menu .hyt-folder-loose .hyt-roadmap-row.is-on')).toHaveCount(0);
  await page.screenshot({ path: shot('roadmap-folders-1280.png'), fullPage: false });

  /* a new folder is made by moving a roadmap into it */
  const looseRow = page.locator('#hyt-roadmap-menu .hyt-folder-loose .hyt-roadmap-row');
  await looseRow.locator('[data-move]').click();
  await looseRow.locator('[data-move-input]').fill('Autumn');
  await looseRow.locator('[data-move-add]').click();
  await expect(page.locator('#hyt-roadmap-menu .hyt-folder', { hasText: 'Autumn' }).locator('.hyt-roadmap-entry-name')).toHaveText(['Loose plan'], { timeout: 30000 });

  /* and a folder loses its last roadmap by taking it out again */
  const autumnRow = page.locator('#hyt-roadmap-menu .hyt-folder', { hasText: 'Autumn' }).locator('.hyt-roadmap-row');
  await autumnRow.locator('[data-move]').click();
  await autumnRow.locator('[data-move-to=""]').click();
  await expect(page.locator('#hyt-roadmap-menu .hyt-folder-loose .hyt-roadmap-entry-name')).toHaveText(['Loose plan'], { timeout: 30000 });
  await expect(page.locator('#hyt-roadmap-menu .hyt-folder', { hasText: 'Autumn' })).toHaveCount(0);

  /* the same shelf on a phone */
  await page.setViewportSize({ width: 375, height: 812 });
  if (!(await page.locator('#hyt-roadmap-menu').isVisible())) await trigger.click();
  await expect(page.locator('#hyt-roadmap-menu .hyt-folder', { hasText: 'Spring' })).toHaveCount(1, { timeout: 20000 });
  await page.screenshot({ path: shot('roadmap-folders-375.png'), fullPage: false });
});

test('the press decides which roadmap opens, whatever the list does before the release', async ({ page }) => {
  const email = 'press.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'PR', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  const token = (await reg.json()).token as string;
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });
  const track = await page.locator('#hyt-rm-track option').evaluateAll((els: Element[]) =>
    (els.map((e) => (e as HTMLOptionElement).value).filter(Boolean))[0]);

  const made: string[] = [];
  for (const name of ['Pressed plan', 'Other plan']) {
    const res = await fetch(API + '/roadmap/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ name, track, roadmap: EMPTY }),
    });
    made.push(String((await res.json()).project.projectId));
  }
  await page.reload();
  await expect(page.locator('#hyt-roadmap-files')).toBeVisible({ timeout: 30000 });
  await page.locator('#hyt-roadmap-files').click();
  await expect(page.locator('#hyt-roadmap-menu [data-open="' + made[0] + '"]')).toHaveCount(1, { timeout: 30000 });

  /* the pointer goes down on one row and comes up on another - which is what a list that redraws
     between press and release does to a person's press. The roadmap under the press is the one that
     opens, because that is the one they pressed. */
  await page.locator('#hyt-roadmap-menu [data-open="' + made[0] + '"]').dispatchEvent('pointerdown', { bubbles: true });
  await page.locator('#hyt-roadmap-menu [data-open="' + made[1] + '"]').dispatchEvent('click', { bubbles: true });
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(made[0]);
});

test('a read that lands after the press does not put the page back on another roadmap', async ({ page }) => {
  const email = 'lateread.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'LR', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  const token = (await reg.json()).token as string;
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });
  const track = await page.locator('#hyt-rm-track option').evaluateAll((els: Element[]) =>
    (els.map((e) => (e as HTMLOptionElement).value).filter(Boolean))[0]);

  const made: string[] = [];
  for (const name of ['Pressed plan', 'Late plan']) {
    const res = await fetch(API + '/roadmap/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ name, track, roadmap: EMPTY }),
    });
    made.push(String((await res.json()).project.projectId));
  }

  /* the plan read is slow and answers with the other roadmap: it lands after the press, which is
     what a phone sees when the account answers slowly. The press is still the press. */
  await page.route('**/api/v1/roadmap?**', async (route) => {
    const answer = await route.fetch();
    const body = await answer.json().catch(() => null);
    if (body && body.roadmap) {
      body.roadmap.projectId = made[1];
      body.projectId = made[1];
    }
    await new Promise((r) => setTimeout(r, 900));
    await route.fulfill({ response: answer, body: JSON.stringify(body || {}) });
  });

  await page.reload();
  await expect(page.locator('#hyt-roadmap-files')).toBeVisible({ timeout: 30000 });
  await page.locator('#hyt-roadmap-files').click();
  await expect(page.locator('#hyt-roadmap-menu [data-open="' + made[0] + '"]')).toHaveCount(1, { timeout: 30000 });
  await page.locator('#hyt-roadmap-menu [data-open="' + made[0] + '"]').click();
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(made[0]);
  /* and it is still the one you are in once the slow read has landed */
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => (window as any).HYT_ROADMAP.projectId())).toBe(made[0]);
});
