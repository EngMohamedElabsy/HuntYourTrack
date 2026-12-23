import { test, expect, Page } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';

/* His 4:40 model: no box under the strip. The strip carries what you are in - a chip per open
 * roadmap, with an icon that says whether it stands on its own or sits inside a folder - and the
 * picker is a select in the same strip, grouped by folder. Choosing a roadmap opens it into the plan;
 * the tools bar follows the chips directly. Move and + New Roadmap stay in the strip.
 *
 * Also held here: the select's first line is about the read (reading, failed, empty are three
 * different sentences), the press decides which roadmap opens, and a read that lands after the press
 * does not take the page back off it. */

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';

test.setTimeout(150_000);

const EMPTY = { ids: [], pos: {}, notes: {}, custom: {}, done: {}, placed: {}, cardText: {}, cards: [], nums: {}, seq: 0, edges: [], view: { x: 0, y: 0, k: 1 } };

async function freshStudent(page: Page) {
  const email = 'strip.' + Date.now() + Math.round(Math.random() * 1000) + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'ST', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  const token = (await reg.json()).token as string;
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });
  const track = await page.locator('#hyt-rm-track option').evaluateAll((els: Element[]) =>
    (els.map((e) => (e as HTMLOptionElement).value).filter(Boolean))[0]);
  return { token, track };
}

async function make(token: string, track: string, name: string, folder = '') {
  const res = await fetch(API + '/roadmap/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ name, track, folder, roadmap: EMPTY }),
  });
  expect(res.ok, 'the roadmap was made').toBe(true);
  return String((await res.json()).project.projectId);
}

test('the strip carries the open roadmap, and the picker is a select in it', async ({ page }) => {
  const { token, track } = await freshStudent(page);
  const alpha = await make(token, track, 'Alpha plan');
  const beta = await make(token, track, 'Beta plan');
  await page.reload();

  const pick = page.locator('#hyt-roadmap-pick');
  await expect(pick).toBeVisible({ timeout: 30000 });
  /* nothing opens as a panel under the row */
  await expect(page.locator('#hyt-roadmap-menu')).toHaveCount(0);
  const beside = await page.evaluate(() => {
    const plan = document.getElementById('hyt-tab-plan')!.getBoundingClientRect();
    const sel = document.getElementById('hyt-roadmap-pick')!.getBoundingClientRect();
    return { planRight: Math.round(plan.right), pickLeft: Math.round(sel.left), sameRow: Math.abs(plan.top - sel.top) < 12 };
  });
  expect(beside.sameRow, 'the picker is in the strip, on the same line as My plan').toBe(true);
  expect(beside.pickLeft).toBeGreaterThanOrEqual(beside.planRight - 2);

  /* both files are offered, newest first, and picking one opens it */
  const values = await pick.locator('option').evaluateAll((els: Element[]) =>
    (els as HTMLOptionElement[]).map((o) => o.value).filter(Boolean));
  expect(values).toEqual([beta, alpha]);
  await pick.selectOption(alpha);
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(alpha);

  /* the strip carries what is open as chips, and the one you are in is marked */
  const chips = page.locator('#hyt-open-docs .hyt-doc');
  await expect(chips.filter({ hasText: 'Alpha plan' })).toHaveCount(1, { timeout: 20000 });
  await expect(page.locator('#hyt-open-docs .hyt-doc.is-on')).toHaveCount(1);
  await expect(page.locator('#hyt-open-docs .hyt-doc.is-on')).toContainText('Alpha plan');

  /* choosing First Roadmap leaves the document you are in - the tabs you had stay open, and none of
     them is the one you are in any more */
  const openBefore = await chips.count();
  await pick.selectOption('');
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe('');
  await expect(page.locator('#hyt-open-docs .hyt-doc.is-on')).toHaveCount(0);
  await expect(chips).toHaveCount(openBefore);
  /* and the plan and its tools are still the page you are on */
  await expect(page.locator('#hyt-graph')).toBeVisible();
  await expect(page.locator('#hyt-tidy')).toBeVisible();
});

test('a roadmap in a folder and one outside it: the chip says which, the picker groups them', async ({ page }) => {
  const { token, track } = await freshStudent(page);
  const filed = await make(token, track, 'Filed plan', 'Spring');
  const loose = await make(token, track, 'Loose plan');
  await page.reload();

  const pick = page.locator('#hyt-roadmap-pick');
  await expect(pick.locator('option')).toHaveCount(3, { timeout: 30000 });
  const groups = await pick.locator('optgroup').evaluateAll((els: Element[]) =>
    (els as HTMLOptGroupElement[]).map((g) => g.label));
  expect(groups).toEqual(['Spring', 'Not in a folder']);

  await pick.selectOption(filed);
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(filed);
  /* the chip says the roadmap is inside a folder - the icon and the folder's own tag */
  const chip = page.locator('#hyt-open-docs .hyt-doc').first();
  await expect(chip).toContainText('Filed plan');
  await expect(chip.locator('.hyt-doc-folder')).toHaveText('Spring');
  await expect(chip.locator('.hyt-ico')).toHaveCount(1);
  await page.screenshot({ path: shot('roadmap-strip-1280.png'), fullPage: false });

  /* the same chip on a phone */
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(chip).toContainText('Filed plan', { timeout: 20000 });
  await page.screenshot({ path: shot('roadmap-strip-375.png'), fullPage: false });
});

test('Move writes the open roadmap into a folder, and + New Roadmap is still in the strip', async ({ page }) => {
  const { token, track } = await freshStudent(page);
  const one = await make(token, track, 'Alpha plan');
  await page.reload();
  const pick = page.locator('#hyt-roadmap-pick');
  await expect(pick).toBeVisible({ timeout: 30000 });
  await pick.selectOption(one);
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(one);

  /* Move is in the strip, and the folder is typed there - a folder exists by receiving a roadmap */
  await expect(page.locator('#hyt-roadmap-move')).toBeVisible();
  await page.locator('#hyt-roadmap-move').click();
  await page.locator('#hyt-roadmap-folder').fill('Autumn');
  await page.locator('#hyt-roadmap-folder').press('Enter');
  await expect(page.locator('#hyt-open-docs .hyt-doc-folder')).toHaveText('Autumn', { timeout: 30000 });
  await expect(pick.locator('optgroup')).toHaveCount(1);

  /* and taking it out again leaves no folder behind */
  await page.locator('#hyt-roadmap-move').click();
  await page.locator('#hyt-roadmap-folder').fill('');
  await page.locator('#hyt-roadmap-folder').press('Enter');
  await expect(page.locator('#hyt-open-docs .hyt-doc-folder')).toHaveCount(0, { timeout: 30000 });
  await expect(pick.locator('optgroup')).toHaveCount(0);

  /* the create action is still reachable from the strip */
  await expect(page.locator('#hyt-roadmap-new')).toBeVisible();
  await page.locator('#hyt-roadmap-new').click();
  await expect(page.locator('#hyt-project-form')).toBeVisible({ timeout: 20000 });
});

test('the picker says the read failed instead of claiming the account is empty', async ({ page }) => {
  await freshStudent(page);
  await page.route('**/api/v1/roadmaps', (route) => route.fulfill({ status: 500, body: 'nope' }));
  await page.reload();
  const pick = page.locator('#hyt-roadmap-pick');
  await expect(pick.locator('option').first()).toContainText('could not be read', { timeout: 30000 });
  await expect(pick.locator('option').first()).not.toContainText('No roadmaps yet');
});

test('the press decides which roadmap opens, whatever the strip does before the release', async ({ page }) => {
  const { token, track } = await freshStudent(page);
  const first = await make(token, track, 'Pressed plan');
  const second = await make(token, track, 'Other plan');
  await page.reload();
  const pick = page.locator('#hyt-roadmap-pick');
  await expect(pick).toBeVisible({ timeout: 30000 });
  await pick.selectOption(first);
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(first);
  await pick.selectOption(second);
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(second);

  /* pointerdown on the first chip and click on the second: the one pressed is the one opened */
  const chips = page.locator('#hyt-open-docs .hyt-doc-name');
  const firstChip = page.locator('#hyt-open-docs [data-open="' + first + '"]');
  const secondChip = page.locator('#hyt-open-docs [data-open="' + second + '"]');
  await expect(chips).toHaveCount(2);
  await firstChip.dispatchEvent('pointerdown', { bubbles: true });
  await secondChip.dispatchEvent('click', { bubbles: true });
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(first);
});

test('a read that lands after the press does not put the page back on another roadmap', async ({ page }) => {
  const { token, track } = await freshStudent(page);
  const pressed = await make(token, track, 'Pressed plan');
  const other = await make(token, track, 'Late plan');

  await page.route('**/api/v1/roadmap?**', async (route) => {
    const answer = await route.fetch();
    const body = await answer.json().catch(() => null);
    if (body && body.roadmap) { body.roadmap.projectId = other; body.projectId = other; }
    await new Promise((r) => setTimeout(r, 900));
    await route.fulfill({ response: answer, body: JSON.stringify(body || {}) });
  });

  await page.reload();
  const pick = page.locator('#hyt-roadmap-pick');
  await expect(pick).toBeVisible({ timeout: 30000 });
  await pick.selectOption(pressed);
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(pressed);
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => (window as any).HYT_ROADMAP.projectId())).toBe(pressed);
});
