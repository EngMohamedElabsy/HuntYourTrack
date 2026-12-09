import { test, expect } from '@playwright/test';

/* A posting used to be named by its position in a filtered list, and the four consumers
   filtered differently: the jobs page dropped rows the collector marked stale, the details
   page did not, and only two merged hand-added rows. With a stale row in the middle, every
   posting after it opened its neighbour. The identity is now the posting's landing URL.

   The stale row is built here and injected into the document the page fetches, so the test
   does not depend on the shipped file happening to carry one: a refresh can leave every row
   alive, and the behaviour still has to hold. */

const FIXTURE = {
  title: 'Identity fixture: a posting that left the board',
  company: 'Identity fixture',
  location: 'Nowhere',
  employment_type: 'Full time - permanent',
  salary_range: '',
  posted_date: '2026-01-01',
  description: 'A row the collector marked stale, built by the test so the file does not have to carry one.',
  skills: [],
  apply_url: 'https://example.invalid/identity-fixture/stale-row',
  source: 'fixture',
  country: 'Remote / global',
  department: '',
  industry: '',
  experience_level: '',
  remote: true,
  landed_url: 'https://example.invalid/identity-fixture/stale-row',
  verification: 'page answered HTTP 404 on 2026-12-09',
  description_shard: null,
  last_seen: '2026-12-09',
  stale: true,
};

test('the details page opens the posting the card named, past a stale row and at the tail', async ({ page }) => {
  /* the fixture is served to every page in the context, because the details page reads
     the same file the board does; injecting it into only the board would compare two
     different lists. */
  await page.context().route('**/data/jobs-live.json', async (route) => {
    const response = await route.fetch();
    const file = await response.json();
    const rows = file.jobs.slice();
    rows.splice(Math.min(155, rows.length), 0, { ...FIXTURE });
    await route.fulfill({ response, json: { ...file, jobs: rows } });
  });

  await page.goto('/pages/jobs.html');
  await expect(page.locator('#hyt-job-q')).toBeAttached({ timeout: 20000 });

  const data = await page.evaluate(async () => {
    const file = await (await fetch('/data/jobs-live.json')).json();
    const rows = file.jobs;
    const taken = new Set();
    const usable = rows.filter(window.HYT_CATALOG.usableJob)
      .map((j) => ({ title: j.title, id: window.HYT_CATALOG.jobIdentity(j, taken) }));
    const stale = rows.filter((j) => j.stale).map((j) => ({ title: j.title, id: window.HYT_CATALOG.jobIdentity(j) }));
    return { usable, stale, total: rows.length };
  });

  // the row the test built is one the code treats as stale, and it stays out of the usable list
  expect(data.stale.map((r) => r.title)).toContain(FIXTURE.title);
  expect(data.usable.map((r) => r.title)).not.toContain(FIXTURE.title);
  expect(data.usable.length).toBe(data.total - data.stale.length);

  // past the stale row (it sits at raw index 155) and at the very tail
  for (const i of [160, 300, data.usable.length - 2]) {
    const row = data.usable[i];
    const details = await page.context().newPage();
    await details.goto('/pages/details.html?type=job&id=' + encodeURIComponent(row.id));
    await expect(details.locator('#details-root h1')).toHaveText(row.title, { timeout: 25000 });
    await details.close();
  }

  // and the stale row itself does not open a posting
  for (const row of data.stale) {
    const details = await page.context().newPage();
    await details.goto('/pages/details.html?type=job&id=' + encodeURIComponent(row.id));
    await expect(details.locator('#details-root')).toContainText('not in the catalogue', { timeout: 25000 });
    await details.close();
  }
});
