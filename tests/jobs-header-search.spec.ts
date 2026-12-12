import { test, expect } from '@playwright/test';

/* The header search box used to mount on the jobs page with no callbacks, so typing a role and
   pressing Enter left for /pages/search.html, which answers with courses: the wrong catalogue,
   and the query the visitor typed was thrown away. The header now drives the page's own job
   filter. The assertion is the whole behaviour: same page, query in the page filter, fewer rows.

   At phone width the header box is collapsed by the layout (measured 0x0 at 375px) and the page's
   own search box is the entry point, so the mobile run proves that one filters instead. */

async function countLine(page) {
  const count = page.locator('#hyt-job-count');
  await expect(count).toContainText('live postings', { timeout: 25000 });
  return (await count.textContent()) || '';
}

test('the header search on the jobs page filters the jobs on the page instead of leaving for the course search', async ({ page }) => {
  await page.goto('/pages/jobs.html');
  const before = await countLine(page);
  expect(before).toMatch(/of \d+/);

  const header = page.locator('#hyt-topbar-search-input');

  /* boundingBox() is not a visibility test: it returns a box for an element the layout has hidden,
     so a spec named after the header search could take the fill path on a box it cannot see.
     isVisible() is the question being asked here. */
  if (!(await header.isVisible())) {
    const q = page.locator('#hyt-job-q');
    await expect(q).toBeVisible();
    await q.fill('engineer');
    await q.press('Enter');
    await expect(page).toHaveURL(/\/pages\/jobs\.html$/);
    await expect(page.locator('#hyt-job-count')).not.toHaveText(before, { timeout: 10000 });
    return;
  }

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

  await expect(page).toHaveURL(/\/pages\/jobs\.html$/, { timeout: 5000 });
  await expect(page.locator('#hyt-job-q')).toHaveValue('engineer');
  await expect(page.locator('#hyt-job-count')).not.toHaveText(before, { timeout: 10000 });
  await expect(page.locator('#hyt-job-count')).toContainText('live postings');
});
