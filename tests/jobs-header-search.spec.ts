import { test, expect } from '@playwright/test';

/* This spec used to assert the opposite of what it asserts now, and the history is the point.

   The header box used to mount on the jobs page with no callbacks, so typing a role and pressing
   Enter left for /pages/search.html, which answered with courses - the wrong catalogue - and threw
   the query away. The fix then made both boxes on the board filter the jobs in place, and this
   spec held that: same page, query in the page filter, fewer rows.

   That premise has gone. The search page searches the same live postings the board draws
   (frontend/pages/search.html reads store.getAllJobs() into matchedJobs and names a Jobs tab), so
   leaving the board no longer means leaving the catalogue. US1053 made Enter the site-wide
   question on every public search box, and the jobs board keeps the same rule as the rest of the
   site: typing filters the jobs here, Enter asks the whole site, and the answer opens on the Jobs
   tab with the query in the address.

   At phone width the header box is collapsed by the layout (measured 0x0 at 375px), so the mobile
   run proves the board's own box carries the same rule. */

test('Enter on the jobs board asks the whole site and opens the jobs tab', async ({ page }) => {
  await page.goto('/pages/jobs.html');
  /* The board prints no count line any more: his words of 22 December took "Showing 16 of 2,467
     postings in 11 sections" away, because it counted the page's own drawing rather than the board,
     and jobs.js's countLine() now returns nothing. What proves the board drew a real total is the
     board itself: its rows, and the All chip that carries the number the line used to. */
  await expect(page.locator('#hyt-job-list .hyt-job-card').first()).toBeVisible({ timeout: 25000 });
  const boardTotal = Number(
    String(await page.locator('#hyt-job-index [data-subbar-group=""] em').textContent()).replace(/[^\d]/g, ''),
  );
  expect(boardTotal, 'the board says how many postings it holds').toBeGreaterThan(0);

  const header = page.locator('#hyt-topbar-search-input');

  /* boundingBox() is not a visibility test: it returns a box for an element the layout has hidden,
     so a spec named after the header search could take the fill path on a box it cannot see.
     isVisible() is the question being asked here. */
  if (!(await header.isVisible())) {
    const q = page.locator('#hyt-job-q');
    await expect(q).toBeVisible();
    await q.fill('engineer');
    await q.press('Enter');
  } else {
    /* Typing, not filling. In this suite's config (static host on one port, the API on another)
       click() and fill() do not complete on this input inside Playwright's actionability gate, while
       the box is demonstrably fine: isVisible() true, boundingBox 193x40, elementFromPoint at its
       centre returns the input itself, and keyboard typing leaves it holding exactly the query with
       focus intact. fill() sets a value and fires one event; a person produces a key per character
       with the node surviving all of them, and "can be typed into" is the claim this test makes. */
    /* click() would have proved the box is reachable as well as typeable, and it cannot run here, so
       that half is asserted directly: nothing may be sitting on top of the input. */
    const reachable = await header.evaluate((el) => {
      const r = (el as HTMLElement).getBoundingClientRect();
      const hit = document.elementFromPoint(Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2));
      return hit === el;
    });
    expect(reachable, 'something is covering the header search box').toBe(true);
    await header.focus();
    await page.keyboard.type('engineer', { delay: 40 });
    await page.keyboard.press('Enter');
  }

  /* The whole rule in one line: the query is in the address, and the tab that answers a jobs
     question is the one that opened. */
  await expect(page).toHaveURL(/\/pages\/search\.html\?q=engineer&tab=jobs$/, { timeout: 15000 });
  await expect(page.locator('#hyt-search-tab-jobs')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#unified-search-input')).toHaveValue('engineer');

  /* The count is painted after the jobs load, and it starts as an ellipsis, so this waits for a
     real number rather than reading whatever the span says first. The board's own filter and this
     tab do not agree digit for digit (measured: "engineer" narrows the board's feed to 699 and
     counts 847 in the store's full set, "python" is 445 in both) because the board filters its
     feed with its own predicate while the search page ranks every posting the store holds; that
     difference predates this change and is not what this spec is about. */
  const jobsTabCount = page.locator('#tab-count-jobs');
  await expect(jobsTabCount).toHaveText(/[1-9][0-9,]*/, { timeout: 30000 });
  await expect(page.locator('#search-results-root')).toContainText(/engineer/i);
});
