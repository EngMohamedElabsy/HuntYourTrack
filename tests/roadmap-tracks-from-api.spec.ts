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
  /* The write is recorded when it is SENT, not when its response comes back. This listened on
     `response`, and on 25 December it read zero writes while the account already held the row: the
     account poll is the test's own fetch, so it can see the row before the page's own response
     events have been delivered. Measured with both listeners on the same run - at the assertion,
     requests held "POST /api/v1/roadmap/projects" and responses did not, and 1.5 s later responses
     held "POST /api/v1/roadmap/projects 201" and "PUT /api/v1/roadmap 200". A test that reads the
     wire must read the wire's own moment, and the row in the account is asserted separately below. */
  page.on('request', (r) => {
    const url = r.url();
    if (!url.includes('/api/v1/roadmap')) return;
    posts.push(r.method() + ' ' + url.replace(SITE, '').split('?')[0]);
  });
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
  /* the row reaches the account through the write this page uses for a plan: a create on a fresh
     track is a POST, a rename of the plan the track already wrote is a PUT. What matters is that a
     write happened and the account holds the name. */
  /* The two writes the create makes, named: the project row it creates, and the plan the track's
     seed wrote, renamed. Polled because the request event lands a tick after the row is readable. */
  await expect.poll(async () => posts.filter((p) => !p.startsWith('GET ')), { timeout: 20000 })
    .toEqual(expect.arrayContaining(['POST /api/v1/roadmap/projects', 'PUT /api/v1/roadmap']));
});

test('Create with no track is on the account, and says the track is what is missing', async ({ page }) => {
  const { account } = await student(page);
  await page.route('**/courses-catalog.json', (route) => route.fulfill({ status: 404, body: 'not found' }));
  await page.route('**/api/v1/tracks', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(TRACKS) }));
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.locator('#hyt-rm-track')).toBeEnabled({ timeout: 30000 });
  await page.evaluate(() => (window as any).HYT_ROADMAP_SURFACE.openProjectForm());
  await expect(page.locator('#hyt-project-form')).toBeVisible({ timeout: 20000 });
  await page.fill('#hyt-project-name', 'No track yet');
  await page.getByRole('button', { name: /^Create$/ }).first().click();
  /* The name writes the project - ensurePlanName runs inside saveProject (patches 22 and 26) - so a
     create with no track is on the account now, and the page is right to say so. Measured on this
     tree, the statuses read "Saved" and "Created No track yet. No track yet - pick one beside the
     search box whenever you like; it saves as you work." The rule this test was written for was the
     opposite (a plan with no track stayed in the browser), so it asks the account which is true and
     then asks the page to name what is still missing, instead of matching a sentence about saving. */
  await expect.poll(async () => (await account()).map((r: any) => r.name).join('|'), { timeout: 30000 })
    .toContain('No track yet');
  /* The create's sentence is announced after the save answers, so the account can hold the row a
     tick before the status line names the missing track. Polled for the same reason the account is:
     a bare read here caught the earlier "Saved" from the step before whenever the suite ran under
     load (measured 25 December, the desktop case of this spec alone in the file, 1 of 12 red; six
     of six green in isolation). The assertion is unchanged. */
  await expect.poll(async () => page.evaluate(() => Array.from(document.querySelectorAll('[role="status"]')).map((n) => (n.textContent || '')).join(' ')), { timeout: 20000 })
    .toContain('No track yet - pick one');
});

test('the menu fills from /tracks while the catalogue is still arriving', async ({ page }) => {
  await student(page);
  /* the catalogue is tens of megabytes over many pages on the real stack: three seconds here */
  await page.route('**/courses-catalog.json*', async (route) => {
    await new Promise((r) => setTimeout(r, 3000));
    return route.fulfill({ status: 404, body: 'not yet' });
  });
  await page.route('**/api/v1/tracks', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(TRACKS) }));
  await page.goto(SITE + '/pages/roadmap.html');
  const sel = page.locator('#hyt-rm-track');
  /* well inside the catalogue's own arrival, and the menu already has the account's tracks */
  await expect.poll(async () => sel.locator('option').evaluateAll((els: Element[]) =>
    (els as HTMLOptionElement[]).map((o) => o.value)), { timeout: 2500 })
    .toEqual(expect.arrayContaining(['aaa-from-api', 'bbb-from-api']));
});

test('the course search asks the site, not the file this browser holds', async ({ page }) => {
  await student(page);
  /* a catalogue that never arrives, which is what a stack paging it in looks like to the box */
  await page.route('**/courses-catalog.json*', (route) => route.fulfill({ status: 404, body: 'not served' }));
  await page.route('**/api/v1/tracks', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(TRACKS) }));
  const asked: string[] = [];
  await page.route('**/api/v1/courses?*', (route) => {
    asked.push(route.request().url());
    return route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ success: true, courses: [
        { id: 'course-paradox-and-infinity', title: 'Paradox and Infinity', provider: 'MIT', track: 'science' },
      ], page: 1, limit: 8 }),
    });
  });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.locator('#hyt-rm-q')).toBeVisible({ timeout: 30000 });
  await page.locator('#hyt-rm-q').click();
  await page.locator('#hyt-rm-q').type('Paradox and Infinity', { delay: 30 });
  const hits = page.locator('#hyt-rm-results .hyt-rm-hit');
  await expect(hits.first()).toBeVisible({ timeout: 20000 });
  await expect(hits.first()).toContainText('Paradox and Infinity');
  /* The typed words reach the site, and the box waits a beat before asking it: what this browser
     holds answers on the keystroke, and the site's answer replaces that list 220ms later. So this
     waits for the question rather than reading the list at the moment the local answer appeared -
     the read that had not gone out yet was a fact about the test's clock, not about the search. */
  await expect.poll(() => asked.some((u) => u.includes('q=paradox')), { timeout: 15000 })
    .toBe(true);
  /* and the row it offers is the site's own course id, which is what a plan node is made of */
  await hits.first().click();
  await expect(page.locator('.hyt-node')).toHaveCount(1, { timeout: 20000 });
});

test('a course the site knows and this browser does not becomes a box, and stays after a reload', async ({ page }) => {
  const { token, account } = await student(page);
  await page.route('**/api/v1/courses?*', (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ success: true, courses: [
      { id: 'course-paradox-and-infinity', title: 'Paradox and Infinity', provider: 'MIT', track: 'general' },
    ], page: 1, limit: 8 }),
  }));
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.locator('#hyt-rm-q')).toBeVisible({ timeout: 30000 });
  await page.locator('#hyt-rm-q').click();
  await page.locator('#hyt-rm-q').type('Paradox and Infinity', { delay: 30 });
  const hit = page.locator('#hyt-rm-results .hyt-rm-hit').first();
  await expect(hit).toBeVisible({ timeout: 25000 });
  await hit.click();
  await expect(page.locator('.hyt-node')).toHaveCount(1, { timeout: 20000 });
  /* it is a box on the plan, and on the account once the plan has a name and a track */
  await expect(page.locator('#hyt-project-form')).toBeVisible({ timeout: 20000 });
  await page.fill('#hyt-project-name', 'Paradox plan');
  await page.getByRole('button', { name: /^Create$/ }).first().click();
  const sel = page.locator('#hyt-rm-track');
  await expect.poll(async () => sel.locator('option').evaluateAll((els: Element[]) =>
    (els as HTMLOptionElement[]).map((o) => o.value).filter(Boolean).length), { timeout: 30000 }).toBeGreaterThan(1);
  await sel.selectOption('general');
  await expect.poll(async () => (await account()).reduce((n, r) => n + (r.boxes || 0), 0), { timeout: 30000 }).toBeGreaterThan(0);
  await page.reload();
  await expect(page.locator('.hyt-node')).toHaveCount(1, { timeout: 30000 });
});
