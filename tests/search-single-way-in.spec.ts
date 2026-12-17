import { test, expect } from '@playwright/test';

/* Two controls that asked a question the page had already answered.

   On search.html the bar carried a search field and the page carried its own, both writing the same
   ?q= and drawing the same results - the bar's field is the way in to search from everywhere else,
   and on the search page it was a second door to the room the reader was already in. The page's
   field stays, because it sits where the form is; the bar's field is gone from that page and only
   that page, which is stated in the markup where the field would have been.

   On students.html the directory's controls - a name box and two narrowing selects - were drawn
   above "No student has published a profile yet", where they cannot do anything. They now exist
   only when they can act: there is at least one row to narrow, or a filter is on so a
   filtered-empty state can still be cleared. */

test('search.html carries one search field, and it is the page\'s own', async ({ page }) => {
  await page.goto('/pages/search.html');
  /* the bar's field is gone on this page... */
  await expect(page.locator('#hyt-topbar-search-input')).toHaveCount(0);
  /* ...and the page's own field is the one that searches */
  const field = page.locator('#unified-search-input');
  await expect(field).toBeVisible({ timeout: 20000 });
  await field.fill('python');
  await field.press('Enter');
  await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('python');
  const count = page.locator('.hyt-filter-head-count').first();
  await expect.poll(async () => Number(((await count.textContent()) || '').replace(/[^\d]/g, ''))).toBeGreaterThan(0);
});

test('every other page keeps the bar\'s field', async ({ page }) => {
  /* the removal is one page's, not the bar's: the way in from everywhere else is still in the bar.
     At phone width the bar folds its field away, so this asserts the field is still in the page and
     that it is on screen wherever the bar draws it. */
  await page.goto('/pages/students.html');
  const field = page.locator('#hyt-topbar-search-input');
  await expect(field).toHaveCount(1, { timeout: 20000 });
  const wide = (page.viewportSize()?.width || 0) >= 900;
  if (wide) await expect(field).toBeVisible();
});

test('the students directory draws its controls only when they can do something', async ({ page }) => {
  await page.goto('/pages/students.html');
  const controls = page.locator('#sd-controls');
  await expect(page.locator('#sd-count')).toBeVisible({ timeout: 20000 });
  await expect.poll(async () => page.locator('#sd-list > *').count()).toBeGreaterThanOrEqual(0);

  /* the invariant, whichever directory this build ships: controls are on screen when there is a
     row to narrow or a filter to clear, and not otherwise */
  const state = await page.evaluate(() => {
    const c = document.getElementById('sd-controls') as HTMLElement;
    const list = document.getElementById('sd-list') as HTMLElement;
    /* a row is itself the link (.sd-row is an anchor), so count the children that are rows or
       contain one, rather than only children that contain a link */
    const rows = Array.from(list.children).filter((el) => el.matches('.sd-row, a[href]') || el.querySelector('.sd-row, a[href]')).length;
    const box = c.getBoundingClientRect();
    return { hidden: c.hidden, painted: box.height > 0, rows, search: new URL(window.location.href).searchParams.get('q') };
  });
  expect(state.painted, 'a painted control is a visible control, whatever the attribute says').toBe(!state.hidden);
  expect(state.painted).toBe(state.rows > 0 || !!state.search);
});

test('a query with nothing to show keeps the controls so the filter can be cleared', async ({ page }) => {
  await page.goto('/pages/students.html?q=zzzz-nothing-matches-this');
  await expect(page.locator('#sd-count')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('#sd-controls')).toBeVisible();
  await expect(page.locator('#sd-search')).toHaveValue('zzzz-nothing-matches-this');
  const clear = page.getByRole('button', { name: /clear the filters/i }).first();
  await expect(clear).toBeVisible();
  await clear.click();
  await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBeNull();
});
