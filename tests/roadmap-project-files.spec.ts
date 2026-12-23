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
  const entries = page.locator('#hyt-roadmap-list .hyt-roadmap-entry');
  const names = page.locator('#hyt-roadmap-list .hyt-roadmap-entry-name');

  /* the list settles on the account's answer; which roadmap the page opens on is its own business,
     so the assertions are about the shape, not about a fixed count */
  await expect.poll(async () => (await names.allInnerTexts()).join('|'), { timeout: 30000 })
    .toContain('Alpha plan');
  await expect.poll(async () => (await names.allInnerTexts()).join('|'), { timeout: 30000 })
    .toContain('Beta plan');

  /* the open one is first and is called "My Roadmap"; the rest carry their own names */
  await expect(names.nth(0)).toHaveText('My Roadmap');
  await expect(entries.nth(0)).toHaveAttribute('aria-current', 'true');
  const shown = await names.allInnerTexts();
  expect(shown.filter((n) => n === 'Alpha plan').length, 'a roadmap keeps its own name').toBe(1);
  expect(shown.filter((n) => n === 'Beta plan').length).toBe(1);
  /* and the action is named for what it makes */
  await expect(page.locator('#hyt-roadmap-new')).toContainText('New Roadmap');

  /* the list is on the roadmap, at the top, above the plan */
  const box = await page.evaluate(() => {
    const list = document.getElementById('hyt-roadmap-list')!.getBoundingClientRect();
    const surface = document.getElementById('hyt-roadmap-surface')!.getBoundingClientRect();
    return { listTop: list.top, surfaceTop: surface.top };
  });
  expect(box.listTop).toBeLessThan(box.surfaceTop);
  await page.screenshot({ path: shot('roadmap-list-1280.png'), fullPage: false });

  /* pressing an entry opens that roadmap, in place, with the same tools */
  const target = made[0];
  const entry = page.locator('#hyt-roadmap-list .hyt-roadmap-entry[data-roadmap="' + target + '"]');
  await expect(entry).toHaveCount(1, { timeout: 20000 });
  await entry.click();
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP
    && (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(target);
  await expect(names.nth(0)).toHaveText('My Roadmap');
  /* the tools are still the plan's own: the canvas and its control row are on the page */
  await expect(page.locator('#hyt-graph')).toBeVisible();
  await expect(page.locator('#hyt-tidy')).toBeVisible();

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
  await expect(entries.first()).toBeVisible({ timeout: 20000 });
  await page.screenshot({ path: shot('roadmap-list-375.png'), fullPage: false });
});
