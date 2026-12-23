import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';

/* His 1:37 model: his roadmaps are a list at the top of the roadmap, not a destination of their own.
 * The open one first, called "My Roadmap"; then the others by their own names; then the action that
 * makes a new one, called "New Roadmap". Pressing an entry opens that roadmap and the page stays
 * where it is - the same canvas and the same tools, like walking into a folder.
 *
 * Proved with two roadmaps, because a one-item list hides an ordering or id bug. */

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';

test.setTimeout(150_000);

const EMPTY = { ids: [], pos: {}, notes: {}, custom: {}, done: {}, placed: {}, cardText: {}, cards: [], nums: {}, seq: 0, edges: [], view: { x: 0, y: 0, k: 1 } };

test('the roadmap carries the list of his roadmaps, and an entry opens one', async ({ page }) => {
  const email = 'list.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'RL', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  const token = (await reg.json()).token as string;

  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });

  const track = await page.locator('#hyt-rm-track option').evaluateAll((els: Element[]) =>
    (els.map((e) => (e as HTMLOptionElement).value).filter(Boolean))[0]);
  expect(track).toBeTruthy();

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
  const trigger = page.locator('#hyt-roadmap-files');
  const panel = page.locator('#hyt-roadmap-menu');
  const entries = page.locator('#hyt-roadmap-menu .hyt-roadmap-entry');
  const names = page.locator('#hyt-roadmap-menu .hyt-roadmap-entry-name');

  /* the control sits beside "My plan" in the strip, and the shelf is closed until it is pressed */
  await expect(trigger).toBeVisible({ timeout: 30000 });
  await expect(trigger).toContainText('Roadmaps');
  const beside = await page.evaluate(() => {
    const plan = document.getElementById('hyt-tab-plan')!.getBoundingClientRect();
    const files = document.getElementById('hyt-roadmap-files')!.getBoundingClientRect();
    return { planRight: Math.round(plan.right), filesLeft: Math.round(files.left), sameRow: Math.abs(plan.top - files.top) < 8 };
  });
  expect(beside.sameRow, 'the control is in the strip, on the same line as My plan').toBe(true);
  expect(beside.filesLeft).toBeGreaterThanOrEqual(beside.planRight - 2);
  await expect(panel).toBeHidden();

  await trigger.click();
  await expect(panel).toBeVisible();

  /* the one you are in first, called "First Roadmap"; the rest by their own names */
  /* both files are on the shelf: the one you are in first, under the name "First Roadmap" with its
     own name in the line below, and the other by its own name */
  await expect.poll(async () => (await entries.allInnerTexts()).join('|'), { timeout: 30000 }).toContain('Alpha plan');
  await expect.poll(async () => (await entries.allInnerTexts()).join('|'), { timeout: 30000 }).toContain('Beta plan');
  await expect(names.nth(0)).toHaveText('First Roadmap');
  await expect(entries.nth(0)).toHaveAttribute('aria-current', 'true');
  /* and the action is named for what it makes */
  await expect(page.locator('#hyt-roadmap-new')).toContainText('New Roadmap');
  await page.screenshot({ path: shot('roadmap-menu-1280.png'), fullPage: false });

  /* pressing an entry opens that roadmap, in place, and closes the shelf */
  const target = made[0];
  const entry = page.locator('#hyt-roadmap-menu .hyt-roadmap-entry[data-roadmap="' + target + '"]');
  await expect(entry).toHaveCount(1, { timeout: 20000 });
  await entry.click();
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP
    && (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(target);
  await expect(panel).toBeHidden();
  await expect(page.locator('#hyt-graph')).toBeVisible();
  await expect(page.locator('#hyt-tidy')).toBeVisible();
  /* opened again, the entry you are in is the first one */
  await trigger.click();
  await expect(names.nth(0)).toHaveText('First Roadmap');
  await expect(entries.nth(0)).toContainText('Alpha plan');

  /* no destination of its own: no folder in the top bar, no entry in the dock, no page */
  await expect(page.locator('.hyt-ws-nav-links a[href$="projects.html"]')).toHaveCount(0);
  await expect(page.locator('.mobile-bottom-nav a[href$="projects.html"]')).toHaveCount(0);
  const gone = await page.evaluate(async () => {
    const r = await fetch('pages/projects.html', { cache: 'no-store' });
    return r.status;
  });
  expect(gone, 'the projects page is not a page any more').toBe(404);

  /* and the same row on a phone */
  await page.setViewportSize({ width: 375, height: 812 });
  if (!(await panel.isVisible())) await trigger.click();
  await expect(entries.first()).toBeVisible({ timeout: 20000 });
  await page.screenshot({ path: shot('roadmap-menu-375.png'), fullPage: false });
});
