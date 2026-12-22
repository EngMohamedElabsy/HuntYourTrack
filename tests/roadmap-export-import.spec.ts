import { test, expect, Page, Browser } from '@playwright/test';
import { signIn as signInShared } from './support/sign-in';
import fs from 'node:fs';
import path from 'node:path';

/* A plan leaves one account as a file and comes back identical in another.
 *
 * This is the bar the feature was opened with, and it is a round trip rather than a file: a person
 * builds an arrangement, exports it, hands the file to somebody else, and the arrangement comes
 * back - the order, the written text, the organisation, the courses, the links, the boxes. So the
 * test builds an arrangement that has one of each of those things, exports it, imports it into a
 * second account in a second browser, exports it again, and holds the two files to each other.
 *
 * What it asserts is what a reader would check, not only the bytes: the boxes in the same order,
 * the same written text, the same course ids, the same links, the same marks, and the two files
 * identical line for line apart from the one save stamp that is meant to move (`updatedAt`).
 *
 * The arrangement is built through the page's own controls - the track menu, the search, the own
 * box form, the card editor, the Done button - because the point is what a person actually built.
 */

const LITE = 'http://127.0.0.1:4322';
const PASSWORD = 'HuntYourTrack2026!';
const OWN_LINK = 'https://example.com/booking-page';

/* the track the plan is built on: the first one the catalogue carries, so the ladder the page
   seeds is the authored one rather than a guess */
const TRACK = (() => {
  const file = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'frontend', 'data', 'courses-catalog.json'), 'utf8'));
  const rows = Array.isArray(file) ? file : (file.courses || []);
  return String(rows[0].track || '');
})();

/* api-config.js reads this switch: a stored hytApiBase turns the API on for every page in the
   browser, which is the state a visitor who used ?api= is in */
function apiOn(page: Page) {
  return page.addInitScript((base: string) => {
    try { window.localStorage.setItem('hytApiBase', base); } catch (e) { /* storage blocked */ }
  }, LITE);
}

async function signIn(page: Page, email: string) {
  await signInShared(page, email, { landing: /student\.html/ });
}

async function openRoadmap(page: Page) {
  await page.goto(`${LITE}/pages/roadmap.html`);
  await page.waitForFunction(() => !!(window as any).HYT_ROADMAP && document.querySelectorAll('#hyt-rm-track option').length > 1);
}

async function exportPlan(page: Page, to: string): Promise<string> {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#hyt-rm-export').click()
  ]);
  await download.saveAs(to);
  return fs.readFileSync(to, 'utf8');
}

/* the boxes on the canvas, in the order the plan holds them */
async function planState(page: Page) {
  return page.evaluate(() => (window as any).HYT_ROADMAP.planForFile());
}

test.beforeEach(async ({ page }) => {
  await apiOn(page);
});

test('an arrangement exported from one account and imported into another comes back identical', async ({ page, browser }, testInfo) => {
  /* ── build it ─────────────────────────────────────────────────────────── */
  /* A brand-new account for the builder, for the same reason the receiver gets one: the suite runs
     two projects against one lite server, so a fixed seat would carry the other project's plan into
     this one and the arrangement below would be built on top of it. */
  const builderEmail = `builder.${Date.now()}.${testInfo.project.name}@example.com`;
  const created = await page.request.post(`${LITE}/api/v1/auth/register`, {
    data: { email: builderEmail, password: PASSWORD, name: 'Roadmap Builder' }
  });
  expect(created.ok(), `the builder account is created (${created.status()})`).toBeTruthy();
  await signIn(page, builderEmail);
  await openRoadmap(page);
  expect((await planState(page)).ids.length, 'a new account starts with no plan').toBe(0);

  /* the track, whose ladder is offered rather than written: choosing it leaves the board empty,
     and the offer on the band is what puts the boxes across five layers, in ladder order */
  await page.selectOption('#hyt-rm-track', TRACK);
  await page.locator('#hyt-graph').getByRole('button', { name: /Put all \d+ steps on my plan/ }).click();
  await page.waitForFunction(() => (window as any).HYT_ROADMAP.state.ids.length > 3);

  /* a course on a box: the catalogue's own id, added the way a student adds it */
  await page.fill('#hyt-rm-q', 'python');
  await page.waitForSelector('#hyt-rm-results [data-add]');
  const courseId = await page.getAttribute('#hyt-rm-results [data-add]', 'data-add');
  await page.click('#hyt-rm-results [data-add]');
  expect(courseId).toBeTruthy();

  /* an own box with words and a link, in layer 1, created after boxes that belong to layer 5:
     the plan's order is therefore not its layer order */
  await page.evaluate(() => {
    const details = document.querySelector('.hyt-own-bar') as HTMLDetailsElement | null;
    if (details && !details.open) details.open = true;
  });
  /* The own box is one of the kinds of box the page can add, and its panel opens when its type is
     chosen - so a spec that adds one picks the type first. */
  await page.click('#hyt-add-type-own');
  await page.fill('#hyt-own-label', 'Built a booking page for a local shop');
  await page.fill('#hyt-own-text', 'Two evenings, PHP and MySQL, handed over with a short guide.');
  await page.fill('#hyt-own-url', OWN_LINK);
  await page.selectOption('#hyt-own-layer', '1');
  await page.click('#hyt-own-add');

  /* a box with nothing in it: a title and no words, no link, no course */
  await page.fill('#hyt-own-label', 'A box with nothing in it yet');
  await page.fill('#hyt-own-text', '');
  await page.fill('#hyt-own-url', '');
  await page.click('#hyt-own-add');

  /* edited text: the card's own title, description and note, through the card editor */
  const ids = await page.evaluate(() => (window as any).HYT_ROADMAP.state.ids.slice());
  const editedId = ids[0];
  await page.evaluate((id: string) => {
    const b = document.querySelector(`[data-card-settings="${id}"]`) as HTMLElement | null;
    if (b) b.click();
  }, editedId);
  await page.waitForSelector('dialog.hyt-card-settings input[name="title"]');
  await page.fill('dialog.hyt-card-settings input[name="title"]', 'The step I actually started with');
  await page.fill('dialog.hyt-card-settings textarea[name="blurb"]', 'Rewritten in my own words, not the catalogue blurb.');
  await page.fill('dialog.hyt-card-settings textarea[name="note"]', 'Started this in October, finished the exercises.');
  await page.click('dialog.hyt-card-settings button[type="submit"]');
  await page.waitForSelector('dialog.hyt-card-settings', { state: 'detached' });

  /* one box marked done, which is progress the file has to carry */
  const doneId = ids[1];
  const markDone = async () => page.evaluate((id: string) => {
    const b = document.querySelector(`[data-done="${id}"]`) as HTMLElement | null;
    if (b) b.click();
  }, doneId);
  await markDone();
  if (!(await page.evaluate((id: string) => !!(window as any).HYT_ROADMAP.state.done[id], doneId))) {
    /* the button toggles, so a second press only ever follows a first that did not take */
    await markDone();
  }
  expect(await page.evaluate((id: string) => !!(window as any).HYT_ROADMAP.state.done[id], doneId),
    'the box is marked done on the canvas').toBe(true);

  /* the name he gave this roadmap: the plan's own field, set the way the chips set it */
  await page.evaluate(() => (window as any).HYT_ROADMAP.setFolderName('Backend in six months'));
  await page.waitForFunction(() => document.getElementById('hyt-save-state')?.getAttribute('data-state') === 'server');
  const built = await planState(page);
  const ownIds = Object.keys(built.custom || {});
  const ownWithLink = ownIds.find((id) => (built.custom[id] || {}).url === OWN_LINK);
  const emptyBox = ownIds.find((id) => (built.custom[id] || {}).label === 'A box with nothing in it yet');
  expect(ownWithLink, 'the own box with the link is on the plan').toBeTruthy();
  expect(emptyBox, 'the box with nothing in it is on the plan').toBeTruthy();
  expect(built.ids.indexOf(courseId), 'the course box is on the plan').toBeGreaterThan(-1);

  /* ── export, from the account that built it ───────────────────────────── */
  const fileA = testInfo.outputPath('roadmap-from-the-account-that-built-it.json');
  const textA = await exportPlan(page, fileA);

  /* ── import into another account, in another browser ──────────────────── */
  const other: Browser = browser;
  const second = await other.newContext({ viewport: page.viewportSize() || { width: 1440, height: 900 } });
  const otherEmail = `receiver.${Date.now()}.${testInfo.project.name}@example.com`;
  const registered = await second.request.post(`${LITE}/api/v1/auth/register`, {
    data: { email: otherEmail, password: PASSWORD, name: 'Round Trip' }
  });
  expect(registered.ok(), `the second account is created (${registered.status()})`).toBeTruthy();

  const secondPage = await second.newPage();
  await apiOn(secondPage);
  await signIn(secondPage, otherEmail);
  await openRoadmap(secondPage);
  /* nothing of the arrangement exists in this account: no track, no boxes */
  expect((await planState(secondPage)).ids.length).toBe(0);

  await secondPage.setInputFiles('#hyt-rm-import-file', fileA);
  await expect(secondPage.locator('#hyt-rm-status')).toContainText('Imported');
  await secondPage.waitForFunction(() => document.getElementById('hyt-save-state')?.getAttribute('data-state') === 'server');

  /* ── export again, from the account that received it ──────────────────── */
  const fileB = testInfo.outputPath('roadmap-from-the-account-that-received-it.json');
  const textB = await exportPlan(secondPage, fileB);
  const docA = JSON.parse(textA);
  const docB = JSON.parse(textB);
  const planA = docA.plan;
  const planB = docB.plan;

  /* the format is the same file format, not a second one */
  expect(docB.format).toBe(docA.format);
  expect(docB.version).toBe(docA.version);
  expect(docB.track === undefined && planB.track === planA.track, 'the same track').toBe(true);

  /* what a reader checks, named one by one */
  expect(planB.ids, 'the same boxes, in the same order').toEqual(planA.ids);
  expect(planB.notes, 'the same written notes').toEqual(planA.notes);
  expect(planB.cardText, 'the same edited titles and descriptions').toEqual(planA.cardText);
  expect(planB.custom, 'the same own boxes, with their words and links').toEqual(planA.custom);
  expect(planB.done, 'the same boxes marked done, with the same days').toEqual(planA.done);
  expect(planB.edges, 'the same arrows').toEqual(planA.edges);
  expect(planB.placed, 'the same layers a course was put in').toEqual(planA.placed);
  expect(planB.nums, 'the same numbers').toEqual(planA.nums);
  expect(planB.seq).toBe(planA.seq);
  expect(planB.layers, 'the same number of layers').toBe(planA.layers);
  expect(planB.layout, 'the same layout').toBe(planA.layout);
  expect(planB.pos, 'every box in the same place').toEqual(planA.pos);
  expect(planB.view, 'the same view of the canvas').toEqual(planA.view);

  /* the four things the arrangement was built to have, asserted by name */
  expect(planB.ids.indexOf(courseId), 'the course id is on the same box').toBe(planA.ids.indexOf(courseId));
  expect(planB.custom[ownWithLink].url, 'the link is still there').toBe(OWN_LINK);
  expect(planB.custom[ownWithLink].text, 'the own box still says what it said').toBe(planA.custom[ownWithLink].text);
  expect(planB.custom[emptyBox], 'the empty box is still there, still empty').toEqual(planA.custom[emptyBox]);
  expect(planB.cardText[editedId].title, 'the edited title is still there').toBe('The step I actually started with');
  expect(planA.done[doneId], 'the arrangement has a done mark to carry').toBeTruthy();
  expect(planB.done[doneId], 'the done mark is still there, with the day it was made').toEqual(planA.done[doneId]);

  /* the layers are out of the ladder's order and stay that way: a layer-1 box sits after the
     layer-5 boxes, which is the "organisation" a round trip must not tidy up */
  const layerOf = (plan: any, id: string) => (plan.custom[id] || {}).layer;
  const lastOwn = planA.ids[planA.ids.length - 1];
  expect(layerOf(planA, lastOwn), 'the last box is in layer 1, not the last layer').toBe(1);
  expect(layerOf(planB, lastOwn)).toBe(1);

  /* ── and the two files, line for line ─────────────────────────────────── */
  const withoutStamp = (text: string) => text.split('\n').filter((line) => !line.includes('"updatedAt"'));
  expect(withoutStamp(textB), 'the two files differ only by the save stamp').toEqual(withoutStamp(textA));
  /* the stamp is the one thing that moves, and it moves because the import saved the plan again */
  expect(planB.updatedAt).not.toBe(planA.updatedAt);

  /* nothing about either account is in either file */
  for (const text of [textA, textB]) {
    expect(text).not.toContain('@');
    expect(text).not.toMatch(/"user|userId|account_id|session|token"/);
  }

  await second.close();
});
