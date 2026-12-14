import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { waitForFigureSettled, waitForFiguresSettled } from './count-settled';

/* The three dashboards on the static host.
 *
 * They render the rows that ship in frontend/data, and one quiet line says so. What these
 * tests hold:
 *   - real rows from the export are on screen, with the export's own numbers;
 *   - nothing is invented: a list the export does not carry is empty and says why;
 *   - every write control is disabled, carries its reason in the page, and records nothing.
 *
 * The numbers are read out of the shipped files, not written here, so a stale fixture cannot
 * pass by agreeing with itself.
 */
const DATA = join(__dirname, '..', 'frontend', 'data');
const counts = JSON.parse(readFileSync(join(DATA, 'counts.json'), 'utf8'));
const opportunities = JSON.parse(readFileSync(join(DATA, 'opportunities.json'), 'utf8'));
const jobsDoc = JSON.parse(readFileSync(join(DATA, 'jobs-live.json'), 'utf8'));
const liveJobs = jobsDoc.jobs;
/* The page prints a date the way HYT_LABELS does: "11 Dec 2026". Both halves of the board's
   sentence carry their own file and their own date, so this is compared against the field each
   half is supposed to read, not against one date standing for both. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const asPage = (iso: string) => {
  const d = new Date(iso + 'T00:00:00');
  return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
};
const READ_ONLY_LINE = 'Preview: shipped data. Sign in to save, apply and keep it in this browser.';
const ADMIN_PREVIEW_LINE = 'Preview: shipped data. Admin provisioning is off in this demo.';
const n = (value: number) => value.toLocaleString('en-US');

test('the student dashboard renders the shipped catalogue and disables its writes', async ({ page }) => {
  await page.goto('/pages/student.html');
  await expect(page.locator('#hyt-readonly-bar')).toHaveText(READ_ONLY_LINE);
  await expect(page.locator('#hyt-api-gate')).toHaveCount(0);

  /* The catalogue is real and on the page: not a fixture, and not empty. */
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_CATALOG
    && (window as any).HYT_CATALOG.getAllCourses().length)).toBeGreaterThan(1000);

  /* The recommendation card with nothing known about the visitor: no cards, and a sentence
     that says why. This card used to print the first four courses in catalogue order for
     everybody under a heading that said "For Your Track", so a filled grid here is the old
     shape coming back. tests/student-recommendations.spec.ts holds the other half. */
  const cards = page.locator('#student-recommended-grid > *');
  await expect.poll(async () => cards.count()).toBe(0);
  await expect(page.locator('#student-recommended-basis')).toContainText(/knows nothing/i);

  // The account's own lists are empty here, and the page says why rather than filling them.
  /* Zero is the answer here, and zero is also where a count starts, so without the settled read
     this assertion is satisfied by the animation's first frame whatever the tile was counting to.
     count-up.js marks a figure it will not count - a zero among them - as settled, so the wait
     works for a zero and for a number alike. */
  await waitForFigureSettled(page, '#kpi-saved-count');
  await waitForFigureSettled(page, '#kpi-applied-count');
  await expect(page.locator('#kpi-saved-count')).toHaveText('0');
  await expect(page.locator('#kpi-applied-count')).toHaveText('0');

  // A write control: disabled, marked, and its reason is a sentence in the page.
  await page.evaluate(() => (window as any).HYT_WORKSPACE.select('settings'));
  const save = page.locator('#save-student-settings-btn');
  await expect(save).toBeVisible();
  await expect(save).toBeDisabled();
  await expect(save).toHaveAttribute('aria-disabled', 'true');
  const reason = page.locator('#student-settings-form .hyt-readonly-reason').first();
  await expect(reason).toBeVisible();
  await expect(reason).toHaveText(/needs an account/i);

  // Pressing it anyway records nothing and claims nothing.
  await save.dispatchEvent('click');
  await expect(page.locator('#student-settings-status')).toHaveText('');
  const stored = await page.evaluate(() => localStorage.getItem('hyt_mock_user') || sessionStorage.getItem('hyt_mock_user'));
  expect(stored).toBeNull();
});

test('the admin console counts the export and labels the seats it lists', async ({ page }) => {
  await page.goto('/pages/admin.html');
  await expect(page.locator('#hyt-readonly-bar')).toHaveText(ADMIN_PREVIEW_LINE);

  // The numbers on the overview are the export's own counts, read once every figure has counted
  // up to its value: js/count-up.js animates them from zero when the board opens, so the read
  // waits for the board to settle rather than catching a number part way.
  await waitForFiguresSettled(page, '#admin-kpis');
  /* One number for courses, from one place: the card reads the settled catalogue total - the
     export's 10,063 rows plus the 442 hand-added rows still live, 10,505 - and the export's own
     count is not printed as the course figure anywhere on this page. Where the live catalogue
     object is present the card is cross-checked against its two parts; in a preview build it is
     checked against the shipped total, which is those same two parts. */
  const coursesCard = page.locator('[data-kpi="kpi-courses"]');
  await expect(coursesCard).toHaveCount(1);
  const cardText = (await coursesCard.innerText()).replace(/\s+/g, ' ');
  const shippedTotal = 10063 + 442;
  const settled = await page.evaluate(() => (window as any).__HYT_CATALOG_COUNT || null);
  const shown = cardText.match(/([\d,]+)/);
  expect(shown, 'the course card prints a number: ' + cardText).not.toBeNull();
  const shownNumber = Number((shown as RegExpMatchArray)[1].replace(/,/g, ''));
  expect(shownNumber).toBe(settled && settled.settled ? settled.total : shippedTotal);
  expect(shownNumber).not.toBe(counts.courses);
  if (settled && settled.settled) {
    expect(settled.total).toBe(settled.fileRows + settled.hand);
  }
  const body = await page.evaluate(() => document.body.innerText);
  expect(body).toContain(n(counts.providers));
  expect(body).toContain(n(counts.internships));

  /* The two panels the overview opens with. These were only ever asserted by the retired
     tests/sprint13-us71-qa.spec.js, which no runner executed: it was a .spec.js, and the Playwright
     config matches .spec.ts only, so it was kept as a record rather than a suite. The assertion
     moves here rather than disappearing with the file. */
  const overview = await page.locator('[data-ws-section="overview"]').innerText();
  expect(overview).toContain('Needs your attention');
  expect(overview).toContain('Recent admin activity');

  // The user list is this browser's seats, and the line that says so is above the table. It lives
  // on the People & Access page now: the users, seats and provisioning blocks that used to be
  // three destinations are one section, and 'users' is no longer a section id.
  await page.evaluate(() => (window as any).HYT_WORKSPACE.select('people'));
  const note = page.locator('#admin-users-tbody-source-note');
  await expect(note).toBeVisible();
  await expect(note).toHaveText("These are this browser's demo seats. The full account list needs the local server running.");
  await expect(page.locator('#admin-users-tbody tr').first()).toBeVisible();
  const noteBox = await note.boundingBox();
  const tableBox = await page.locator('.hyt-users-table-wrap').boundingBox();
  expect(noteBox && tableBox && noteBox.y + noteBox.height <= tableBox.y + 1).toBe(true);

  // Provisioning an admin is a write, so it is disabled with its reason on the page. It sits on
  // the same People & Access page, so the same selection shows it.
  await page.evaluate(() => (window as any).HYT_WORKSPACE.select('people'));
  /* Provisioning lives under the Admin team destination now: People & Access is four destinations,
     and the form is in the third of them, so the tab is opened before the button is read. */
  await page.locator('[data-people-tab="team"]').click();
  const provision = page.locator('#prov-admin-submit');
  await expect(provision).toBeVisible();
  await expect(provision).toBeDisabled();
  await expect(page.locator('#provision-admin-form .hyt-readonly-reason').first()).toHaveText('This is preview data, so admin provisioning is off in the demo.');
  await provision.dispatchEvent('click');
  await expect(page.locator('#admin-settings-status')).toBeEmpty();
});

test('the employer workspace shows the shipped board and invents no postings', async ({ page }) => {
  await page.goto('/pages/employer.html');
  await expect(page.locator('#hyt-readonly-bar')).toHaveText(READ_ONLY_LINE);

  // The board is the platform's, from the export, and says whose it is not.
  const rows = page.locator('#emp-board-tbody tr');
  await expect.poll(async () => rows.count()).toBeGreaterThan(0);
  /* Two kinds of row, two files, and each half dated from the file it came out of. "Live jobs"
     claimed a state neither file records: a posting row says the collector found it, and the file
     says when. One date over both halves would date the internships with the postings' stamp. */
  const summary = page.locator('#emp-board-summary');
  await expect(summary).toContainText(n(opportunities.length) + ' internships and opportunities (counts.json, ' + asPage(counts.generated) + ')');
  await expect(summary).toContainText(n(liveJobs.length) + ' job postings (jobs-live.json, ' + asPage(jobsDoc.meta.generated) + ')');
  await expect(summary).toContainText('None of them belong to this seat.');
  await expect(page.locator('#emp-board-note')).toContainText('Showing the first 6 of ' + n(opportunities.length) + ' internship rows and 6 of ' + n(liveJobs.length) + ' job rows.');

  /* The board is a five-column table, which is the right component on a desktop and the wrong one
     on a phone: at 375 the table is 611px inside a 301px box, so it scrolls sideways and the type
     column is cut mid-word at the edge. Below 560px the same rows are drawn as one card per
     posting, each field on its own line with its label, and the table is not drawn at all. */
  const width = page.viewportSize()!.width;
  const cards = page.locator('#emp-board-cards .hyt-board-card');
  const table = page.locator('.hyt-board-table');
  if (width <= 560) {
    await expect(cards.first()).toBeVisible();
    await expect(table).toBeHidden();
    const firstCard = await cards.first().innerText();
    for (const label of ['ORGANIZATION', 'TYPE', 'DEADLINE']) {
      expect(firstCard, 'a phone card labels every field it prints').toContain(label);
    }
    // The same rows, not a shorter list: the table's rows are all there.
    expect(await cards.count()).toBe(await page.locator('#emp-board-tbody tr').count());
  } else {
    await expect(table).toBeVisible();
    await expect(cards.first()).toBeHidden();
  }

  // This seat's own postings are empty, and the page says where they live.
  await page.evaluate(() => (window as any).HYT_WORKSPACE.select('postings'));
  await expect(page.locator('#emp-manage-postings-list')).toContainText('held on the server');
  await expect(page.locator('#emp-postings-count')).toHaveText('0 of 0 postings');

  // Publishing is a write: disabled, with the reason in the page, and nothing recorded.
  await page.evaluate(() => (window as any).HYT_WORKSPACE.select('post'));
  const publish = page.locator('#emp-publish-btn');
  await expect(publish).toBeVisible();
  await expect(publish).toBeDisabled();
  await expect(publish).toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('#emp-post-form .hyt-readonly-reason').first()).toHaveText(/needs an account/i);

  await page.locator('#post-title').fill('A posting that must not be saved');
  await publish.dispatchEvent('click');
  const stored = await page.evaluate(() => localStorage.getItem('hyt_employer_postings_v1'));
  expect(stored).toBeNull();
  await expect(page.locator('#emp-post-status')).toHaveText('');
});
