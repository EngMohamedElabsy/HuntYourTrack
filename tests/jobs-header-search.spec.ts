import { test, expect } from '@playwright/test';

/* The header search box used to mount on the jobs page with no callbacks, so typing a role and
   pressing Enter left for /pages/search.html, which answers with courses: the wrong catalogue,
   and the query the visitor typed was thrown away. The header now drives the page's own job
   filter. The assertion is the whole behaviour: same page, query in the page filter, fewer rows.

   HOW THIS DRIVES THE BOX, and why it is written this way: as a person does it. One click, then
   keys, then read the results line. No fill() - fill() sets a value and fires one event through
   an actionability gate that this suite has hung on more than once, and "can be typed into" is
   the claim the test makes. No branch on visibility or boundingBox: at desktop width the header
   box is the control under test, so the spec runs on the desktop project only and asks for it
   directly (test.skip below). A test that picks its path at runtime is a test that can pass
   without ever touching the control it is named after.

   The phone entry point is a different control with a different job, and it is covered where it
   lives: pages/jobs.html's own #hyt-job-q is what a phone types into, and the header control on
   a phone opens a field the catalogue pages already prove. */

test('typing in the header search on the jobs page filters the jobs in place', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', 'the header search box is collapsed below the nav breakpoint; the phone entry point is the page filter');
  /* The first wait below allows 25s for the dataset line, so the 30s default test timeout leaves
     no room for the typing that follows; measured: a repeat-each run timed out mid-type at 30s. */
  test.setTimeout(60000);
  await page.goto('/pages/jobs.html');

  const count = page.locator('#hyt-job-count');
  await expect(count).toContainText('live postings', { timeout: 25000 });
  const before = (await count.textContent()) || '';
  expect(before).toMatch(/of \d+/);

  const box = page.locator('#hyt-topbar-search-input');
  await expect(box).toBeVisible();

  /* A person's first move is a click on the box. click() proves the box is reachable as well as
     typeable, which is the half of the old failure that mattered: an input nobody can press is
     not a search box however editable it is. */
  await box.click();
  await page.keyboard.type('engineer', { delay: 40 });
  await expect(box).toHaveValue('engineer');

  await page.keyboard.press('Enter');

  /* Still on the jobs page, the query is in the page's own filter, and the results line changed.
     Those three are what a visitor sees; the count of rows underneath is not asserted here because
     the line already states it and the number is the dataset's business. */
  await expect(page).toHaveURL(/\/pages\/jobs\.html$/, { timeout: 5000 });
  await expect(page.locator('#hyt-job-q')).toHaveValue('engineer');
  await expect(count).not.toHaveText(before, { timeout: 10000 });
  await expect(count).toContainText('live postings');
});
