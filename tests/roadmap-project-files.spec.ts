import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';

/* Item 5 of his list, in the shape he gave it on the 1:17 note: Projects is a fixed tab of its
 * own, the same weight as Home. Press it and you see every project file saved on the account;
 * the projects are what you pick between, and New project sits beside them. The Leave control and
 * the projects strip that used to sit inside the roadmap are gone with it - the tab is the way in
 * and the way out.
 *
 * Proved with two projects, because a one-item list hides an ordering or id bug. */

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';

test.setTimeout(150_000);

const EMPTY = { ids: [], pos: {}, notes: {}, custom: {}, done: {}, placed: {}, cardText: {}, cards: [], nums: {}, seq: 0, edges: [], view: { x: 0, y: 0, k: 1 } };

test('Projects is a tab: it lists every project, opens the one picked, and starts a new one', async ({ page }) => {
  const email = 'files.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'FL', role: 'student', password: DEMO_PASSWORD }),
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
    expect(res.ok, 'the project was made').toBe(true);
    made.push(String((await res.json()).project.projectId));
  }

  /* the tab is in the nav, at the same weight as Home, and it goes to the page of projects */
  await page.goto(SITE + '/pages/projects.html');
  await expect(page.locator('#hyt-projects-page .hyt-project-card')).toHaveCount(2, { timeout: 25000 });
  const nav = page.locator('a[href$="projects.html"]:visible');
  await expect(nav.first()).toBeVisible({ timeout: 15000 });
  await expect(page.locator('h1')).toContainText('Projects');
  await expect(page.locator('#hyt-projects-new')).toBeVisible();

  const cards = page.locator('#hyt-projects-page .hyt-project-card');
  const hrefs = await cards.evaluateAll((els: Element[]) => els.map((e) => e.getAttribute('href') || ''));
  console.log('HREFS ' + JSON.stringify(hrefs));
  /* newest first: the project made a moment ago is the one at the top of the shelf */
  expect(hrefs[0]).toContain('roadmap.html?project=' + made[1]);
  expect(hrefs[1]).toContain('roadmap.html?project=' + made[0]);
  await expect(cards.nth(0)).toContainText('Beta plan');
  await expect(cards.nth(1)).toContainText('Alpha plan');
  await page.screenshot({ path: shot('projects-tab-1280.png'), fullPage: false });

  /* picking the older one opens the older one - not the newer, and not none */
  await cards.nth(1).click();
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP
    && (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(made[0]);

  /* the roadmap no longer carries a projects strip or a Leave control: the tab is the way out */
  await expect(page.locator('#hyt-projects-list')).toHaveCount(0);
  await expect(page.locator('#hyt-project-leave')).toHaveCount(0);
  await expect(page.locator('#hyt-project-file')).toHaveCount(0);

  /* New project sits beside the list and opens the naming form on the roadmap */
  await page.goto(SITE + '/pages/projects.html');
  await expect(page.locator('#hyt-projects-page .hyt-project-card')).toHaveCount(2, { timeout: 25000 });
  await page.locator('#hyt-projects-new').click();
  await expect(page).toHaveURL(/roadmap\.html\?new=1/);
  await expect(page.locator('#hyt-project-form')).toBeVisible({ timeout: 25000 });

  /* and the same shelf on a phone */
  await page.goto(SITE + '/pages/projects.html');
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.locator('#hyt-projects-page .hyt-project-card')).toHaveCount(2, { timeout: 25000 });
  await page.screenshot({ path: shot('projects-tab-375.png'), fullPage: false });
});
