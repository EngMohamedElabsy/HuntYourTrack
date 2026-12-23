import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';

/* A stack that serves its courses from its own API and not as the static catalogue file.
 *
 * The roadmap's track menu was built out of that file alone, so on such a stack it held nothing,
 * no track could be chosen, and a roadmap could not be created at all - while the API's own
 * /tracks endpoint answered with the account's 2,536 tracks. The menu reads that answer when the
 * file gives it nothing, and Create says what the account holds rather than what it hopes. */

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';
test.setTimeout(150_000);

const TRACKS = {
  success: true, source: 'mysql:courses',
  tracks: [
    { track: 'aaa-from-api', faculty: 'Data and AI', courses: 412 },
    { track: 'bbb-from-api', faculty: 'Computing', courses: 388 },
  ],
};

async function student(page: any) {
  const email = 'tr.' + Date.now() + Math.round(Math.random() * 999) + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'TR', role: 'student', password: DEMO_PASSWORD }),
  });
  const token = (await reg.json()).token as string;
  await signIn(page, email, { origin: SITE });
  const account = async () => {
    const r = await (await fetch(API + '/roadmaps', { headers: { Authorization: 'Bearer ' + token } })).json();
    return (r.roadmaps || []) as any[];
  };
  return { email, token, account };
}

test('the track menu fills from the API when the catalogue file is not served', async ({ page }) => {
  await student(page);
  await page.route('**/courses-catalog.json', (route) => route.fulfill({ status: 404, body: 'not found' }));
  await page.route('**/api/v1/tracks', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(TRACKS) }));
  await page.goto(SITE + '/pages/roadmap.html');
  const sel = page.locator('#hyt-rm-track');
  await expect(sel).toBeEnabled({ timeout: 30000 });
  /* the API's own tracks are in the menu beside whatever the catalogue holds */
  await expect.poll(async () => sel.locator('option').evaluateAll((els: Element[]) =>
    (els as HTMLOptionElement[]).map((o) => o.value)), { timeout: 20000 })
    .toEqual(expect.arrayContaining(['aaa-from-api', 'bbb-from-api']));
  /* the option's value is the stored track, so the filter still matches it; the words are the
     label the rest of the site prints for it */
  await expect(sel.locator('option[value="aaa-from-api"]')).toHaveText('Aaa From API');
});

test('Create sends its request and the account holds the row', async ({ page }) => {
  const { account } = await student(page);
  await page.route('**/courses-catalog.json', (route) => route.fulfill({ status: 404, body: 'not found' }));
  await page.route('**/api/v1/tracks', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(TRACKS) }));
  const posts: string[] = [];
  page.on('response', (r) => { if (r.url().includes('/api/v1/roadmap')) posts.push(r.request().method() + ' ' + r.url().replace(SITE, '') + ' ' + r.status()); });
  await page.goto(SITE + '/pages/roadmap.html');
  const sel = page.locator('#hyt-rm-track');
  await expect(sel).toBeEnabled({ timeout: 30000 });
  await sel.selectOption('aaa-from-api');
  await page.waitForTimeout(800);
  await page.evaluate(() => (window as any).HYT_ROADMAP_SURFACE.openProjectForm());
  await expect(page.locator('#hyt-project-form')).toBeVisible({ timeout: 20000 });
  await page.fill('#hyt-project-name', 'Cloud Foundations');
  await page.getByRole('button', { name: /^Create$/ }).first().click();
  await expect.poll(async () => (await account()).map((r) => r.name).join('|'), { timeout: 30000 }).toContain('Cloud Foundations');
  const rows = await account();
  expect(rows.filter((r) => r.name === 'Cloud Foundations').length).toBe(1);
  expect(rows[0].track).toBe('aaa-from-api');
  expect(posts.join(' ')).toContain('POST /api/v1/roadmap/projects 201');
});

test('Create with no track does not claim the account holds it', async ({ page }) => {
  await student(page);
  await page.route('**/courses-catalog.json', (route) => route.fulfill({ status: 404, body: 'not found' }));
  await page.route('**/api/v1/tracks', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(TRACKS) }));
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.locator('#hyt-rm-track')).toBeEnabled({ timeout: 30000 });
  await page.evaluate(() => (window as any).HYT_ROADMAP_SURFACE.openProjectForm());
  await expect(page.locator('#hyt-project-form')).toBeVisible({ timeout: 20000 });
  await page.fill('#hyt-project-name', 'No track yet');
  await page.getByRole('button', { name: /^Create$/ }).first().click();
  await expect.poll(async () => page.evaluate(() => Array.from(document.querySelectorAll('[role="status"]'))
    .map((n) => (n.textContent || '')).join(' ')), { timeout: 20000 }).toContain('in this browser only');
  const said = await page.evaluate(() => Array.from(document.querySelectorAll('[role="status"]')).map((n) => (n.textContent || '')).join(' '));
  expect(said).not.toContain('Created');
});
