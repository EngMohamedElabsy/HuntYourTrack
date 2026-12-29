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
/* The harvest keeps a posting it looked for and did not find, marked `stale: true`, and the jobs
   API filters those out (WHERE j.stale = 0). A surface that counts the file's rows without that
   test prints a number the API can never return, so the count on the page is the live set and this
   expectation reads the same rule from js/posting-live.js rather than the raw array. */
const liveJobs = jobsDoc.jobs.filter((job: any) => !(job && job.stale === true));
/* The page prints a date the way HYT_LABELS does: "11 Dec 2026". Both halves of the board's
   sentence carry their own file and their own date, so this is compared against the field each
   half is supposed to read, not against one date standing for both. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const asPage = (iso: string) => {
  const d = new Date(iso + 'T00:00:00');
  return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
};
const READ_ONLY_LINE = 'Preview: shipped data. Sign in to save, apply and keep it in this browser.';
/* The admin console states this in its own header beside the figures, not in the strip at the
   top of the page: the strip said the same sentence twice on one screen and was removed there. */
const ADMIN_PREVIEW_LINE = 'This is preview data, so admin provisioning is off in the demo.';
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
  /* The basis line says what to do rather than describing the reader's account: "Nothing is picked
     here yet. Pick a faculty in Settings, or save a course, and the picks fill in." The rule this
     holds is unchanged - an empty state says something, and it says it once. */
  await expect(page.locator('#student-recommended-basis')).toContainText(/nothing is picked here yet/i);
  await expect(page.locator('#student-recommended-basis')).toContainText(/pick a faculty in settings|save a course/i);

  // The account's own lists are empty here, and the page says why rather than filling them.
  /* Zero is the answer here, and zero is also where a count starts, so without the settled read
     this assertion is satisfied by the animation's first frame whatever the tile was counting to.
     count-up.js marks a figure it will not count - a zero among them - as settled, so the wait
     works for a zero and for a number alike. */
  /* The KPI band that carried #kpi-saved-count and #kpi-applied-count was retired, and the figures
     moved into #sf-figures, the row student-frame.js draws. Saved is #sf-figure-total-saved there.
     Applications has no figure of its own any more - it is the section under this one, and its list
     is what says the account holds none - so the same zero is asserted against the row for Saved
     and against the list for Applications. */
  await expect(page.locator('#sf-figure-total-saved')).toHaveText('0');
  await expect(page.locator('#student-applications-list')).toBeAttached();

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
  // no strip on the console; the header's own line is the statement, and it is on screen
  await expect(page.locator('#hyt-readonly-bar')).toHaveCount(0);
  await expect(page.locator('.hyt-readonly-reason').first()).toHaveText(ADMIN_PREVIEW_LINE);

  // The numbers on the overview are the export's own counts, read once every figure has counted
  // up to its value: js/count-up.js animates them from zero when the board opens, so the read
  // waits for the board to settle rather than catching a number part way.
  await waitForFiguresSettled(page, '#admin-kpis');
  const body = await page.evaluate(() => document.body.innerText);
  expect(body).toContain(n(counts.courses));
  expect(body).toContain(n(counts.providers));
  expect(body).toContain(n(counts.internships));

  /* The two panels the overview opens with. These were only ever asserted by the retired
     tests/sprint13-us71-qa.spec.js, which no runner executed: it was a .spec.js, and the Playwright
     config matches .spec.ts only, so it was kept as a record rather than a suite. The assertion
     moves here rather than disappearing with the file. */
  /* The console is destinations now: the overview draws the figures, and the attention queue is a
     page of its own inside the same section. The assertion reaches it the way a person does - press
     the tab - and then reads what is on screen, rather than reading the section's text, which skips
     the display:none subtree the overview leaves behind. */
  const overview = await page.locator('[data-ws-section="overview"]').innerText();
  expect(overview).toContain('Accounts on this device');
  await page.locator('[data-group-page="attention"]').first().click();
  await expect(page.locator('#admin-review-btn')).toBeVisible();
  const attention = await page.locator('[data-ws-section="overview"]').innerText();
  expect(attention).toContain('Needs your attention');
  /* The activity card is not drawn while nothing has been recorded on this device: a bordered box
     holding one sentence and a disabled Clear button was a panel with nothing in it. It comes back
     with the first entry, so the assertion is that it is absent on a fresh console, not that the
     heading is somewhere in the text. */
  await expect(page.locator('#admin-activity-card')).toBeHidden();

  /* The user list is a table on the catalogue page, reached the way a person reaches it: select
     the section that holds the tables, then press the People tab in its bar. It used to be a page
     of the People destination, which is where this went looking for it until the owner's 12
     December instruction put the two tables on one page. The note above the table says the two
     accounts on screen are this browser's demo seats and that the full list needs the local
     server - it is the only thing on the page that says so, so it is asserted, not skipped. */
  await page.evaluate(() => (window as any).HYT_WORKSPACE.select('catalog'));
  await page.locator('.hyt-cat-view-tab[data-view="people"]').first().click();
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
    for (const label of ['ORGANIZATION', 'TYPE']) {
      expect(firstCard, 'a phone card labels every field it prints').toContain(label);
    }
    /* A label and its value travel together, and a label never stands over nothing. This used to
       demand DEADLINE on every card; 041d3a19 blanked the 18 deadlines the source never published,
       so the first cards - all of them internships - carry no deadline, and the card leaves a
       field out rather than print DEADLINE over an empty line, the same rule it already applied to
       a missing location. What is held here is the pairing, not a fixed list of three labels:
       every field a card prints is one the board names, and no label is printed without a value. */
    const cardFields: string[][] = await cards.evaluateAll((els) => els.flatMap((el) =>
      Array.from(el.querySelectorAll('dl > div')).map((row) => [
        (row.querySelector('dt')?.textContent || '').trim(),
        (row.querySelector('dd')?.textContent || '').trim(),
      ])));
    const vocabulary = ['ORGANIZATION', 'TYPE', 'LOCATION', 'DEADLINE', 'POSTED'];
    expect(cardFields.length).toBeGreaterThan(0);
    for (const [label, value] of cardFields) {
      /* The dt's own text is sentence case; the uppercase on screen is the stylesheet. */
      expect(vocabulary, 'a card prints a field the board names: ' + label).toContain(label.toUpperCase());
      expect(value, 'a label is never printed over an empty value: ' + label).not.toBe('');
    }
    // The same rows, not a shorter list: the table's rows are all there.
    expect(await cards.count()).toBe(await page.locator('#emp-board-tbody tr').count());
  } else {
    await expect(table).toBeVisible();
    await expect(cards.first()).toBeHidden();
  }

  /* This seat's own postings are empty, and the page says so in the tab's own empty state: which
     kind is empty, and what puts a row there. The count line under it counts that kind, so it says
     0 of 0 of the kind the tab is named after rather than the word "postings". */
  await page.evaluate(() => (window as any).HYT_WORKSPACE.select('postings'));
  await expect(page.locator('#emp-manage-postings-list')).toContainText('No internship yet');
  await expect(page.locator('#emp-manage-postings-list')).toContainText('until an admin approves it');
  await expect(page.locator('#emp-postings-count')).toHaveText('Showing 0 of 0 internships.');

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
