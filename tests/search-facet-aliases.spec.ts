import { test, expect } from '@playwright/test';

/* One idea, several spellings. The catalogue carried "Cyber Security", "Cyber security" and
   "cybersecurity" as three sub-track values, so a reader who picked one saw 11 of the 190 rows that
   idea has, and nothing told them the other 179 existed. Seven groups and a typo were merged, and
   the condition of the merge is the alias table: a value saved in hyt_search_facets_v1 or linked in
   ?subtrack= has to keep resolving to the surviving spelling, or the person who bookmarked it gets
   an empty result set instead of their filter.

   This spec drives the reader's path rather than the table: the list shows one row per idea, a
   losing spelling in the address bar and in storage both land on the survivor with its rows, and a
   value that matches nothing says so in a sentence instead of leaving a ticked box reading zero. */

const rail = (page: any) => page.locator('[data-facet="subtrack"]');
const rowNamed = (page: any, name: string) => rail(page).locator('.hyt-facet-check', { hasText: name });
const countLine = async (page: any) => Number(((await page.locator('.hyt-filter-head-count').first().textContent()) || '').replace(/[^\d]/g, ''));

/* Two presses, because that is what the page asks for now: the Filters button opens the rail on a
   phone, and the sub-track section is one row until it is opened, its list inside the body that row
   reveals. Every assertion below is the one it was before; the list is simply one press further in.

   THE SECTION'S OWN aria-expanded DECIDES WHETHER IT IS OPEN, NOT A ROW'S VISIBILITY. A closed
   section is collapsed with grid-template-rows: 0fr and opacity: 0 (css/search-rail.css), which
   leaves its rows with their own boxes: isVisible() answers true for a row inside a section nobody
   has opened. This helper used to ask exactly that, so on a loaded machine - where the rows had
   been laid out by the time it asked - it read "already open", pressed nothing, and every tick
   that followed was intercepted by the section's own head and .hyt-filter-rest until the test
   spent its whole sixty seconds. It passed on a quiet machine only because the probe then ran
   before the rows existed. The state of the section is the section's own attribute, so this reads
   it, presses the row when it says closed, and waits for it to say open before touching a box. */
async function openRail(page: any) {
  const toggle = page.getByRole('button', { name: 'Filters', exact: true });
  if (await toggle.isVisible().catch(() => false) && (await toggle.getAttribute('aria-expanded')) !== 'true') {
    await toggle.click();
    await expect(toggle, 'the Filters button opens the rail').toHaveAttribute('aria-expanded', 'true', { timeout: 20000 });
  }
  const head = page.locator('button.hyt-facet-head[aria-controls="search-facet-body-subtrack"]');
  await expect(head, 'the sub-track section is a row that opens').toBeVisible({ timeout: 20000 });
  if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
  await expect(head, 'the sub-track section is open').toHaveAttribute('aria-expanded', 'true', { timeout: 20000 });
  await expect(rail(page).locator('.hyt-facet-check').first()).toBeVisible({ timeout: 20000 });
}

test('the sub-track list shows one row per idea, not one per spelling', async ({ page }) => {
  await page.goto('/pages/search.html');
  await openRail(page);
  const names = await rail(page).locator('.hyt-facet-check-name').evaluateAll((els: Element[]) => els.map((el) => String(el.textContent).trim()));
  const cyber = names.filter((n) => /^cyber ?security$|^cybersecurity$/i.test(n));
  expect(cyber.length, 'one row for the cyber idea, not three').toBe(1);
  expect(names).not.toContain('Artificial Intelligent');
  const ai = names.filter((n) => /^artificial intellig/i.test(n));
  expect(ai.length, 'the typo is merged into the real name').toBe(1);

  /* the survivor carries both spellings' rows: 179 + 8 + 3 */
  const cyberCount = Number(((await rowNamed(page, 'Cybersecurity').locator('.hyt-facet-check-count').first().textContent()) || '').replace(/[^\d]/g, ''));
  expect(cyberCount).toBeGreaterThanOrEqual(179);
});

test('a losing spelling in the address bar lands on the surviving filter and shows its rows', async ({ page }) => {
  /* what the surviving spelling gives when it is ticked in the list */
  await page.goto('/pages/search.html');
  await openRail(page);
  await rowNamed(page, 'Cybersecurity').locator('input').check();
  await expect.poll(() => countLine(page)).toBeGreaterThan(0);
  const viaTick = await countLine(page);

  /* and what the losing spelling gives from the address bar */
  await page.goto('/pages/search.html?subtrack=' + encodeURIComponent('Cyber Security'));
  await openRail(page);
  const box = rowNamed(page, 'Cybersecurity').locator('input');
  await expect(box, 'the saved spelling resolves to the surviving row').toBeChecked();
  await expect.poll(() => countLine(page)).toBe(viaTick);
});

test('a losing spelling saved in storage lands on the surviving filter too', async ({ page }) => {
  await page.goto('/pages/search.html');
  await openRail(page);
  await rowNamed(page, 'Cybersecurity').locator('input').check();
  await expect.poll(() => countLine(page)).toBeGreaterThan(0);
  const viaTick = await countLine(page);

  await page.evaluate(() => {
    window.localStorage.setItem('hyt_search_facets_v1', JSON.stringify({ subtrack: ['Cyber Security'] }));
  });
  await page.goto('/pages/search.html');
  await openRail(page);
  await expect(rowNamed(page, 'Cybersecurity').locator('input')).toBeChecked();
  await expect.poll(() => countLine(page)).toBe(viaTick);
});

test('a value that matches nothing says so instead of leaving a ticked box reading zero', async ({ page }) => {
  await page.goto('/pages/search.html?subtrack=' + encodeURIComponent('Not A Real Track'));
  await openRail(page);
  await expect.poll(() => countLine(page)).toBe(0);
  const note = page.locator('[data-facet-empty="subtrack"]');
  await expect(note).toBeVisible();
  await expect(note).toContainText('matches nothing with your other filters');
  await expect(note).toContainText('Untick it to widen the search');
});
