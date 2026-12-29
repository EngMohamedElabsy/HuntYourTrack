import { test, expect } from '@playwright/test';

/* The provider facet holds 1,282 values - 44,267px of checkboxes inside a 216px box - and the list
   is honest: every one of those providers has a course, and narrowing to one discipline collapses
   it to 3. What was missing was a way in. There is now one input that hides rows and does nothing
   else, and the two conditions it has to hold are the two this spec drives:

   1. It changes what the facet shows, never what it holds. Typing then clearing puts back the same
      list with the same ticks on it.
   2. It never loses a tick it is hiding. A ticked provider stays visible whatever is typed, so a
      filter can never be applied from a row the reader cannot see, and three ticks still apply
      while the box says something that matches only one of them.

   The Students entry is the other half: it is the only entry in the type list that printed a dash
   where the others print a number, and it now says what it holds - "sign in" - before the press
   rather than explaining itself in the panel afterwards. */

const providerRows = (page: any) => page.locator('[data-facet="provider"] .hyt-facet-check');

/* At phone width the rail is shut until the Filters button opens it, which is the state a person
   starts in there, so every test opens it the way they would.

   Since the rail's sections became one row until they are opened, the provider list is a second
   press: the row carries the section's name and a chevron, and the checkboxes live in the body it
   opens. Both presses are what a student does on this page, so the helper makes both and every
   assertion below is the one it was before - the reason this file exists did not change, only the
   number of things standing between the page and the list.

   THE SECTION'S OWN aria-expanded SAYS WHETHER IT IS OPEN. A closed section keeps its rows in
   layout (grid-template-rows: 0fr, opacity: 0 - css/search-rail.css), so isVisible() is true for
   a row inside a section nobody opened. Probing that was how this helper decided, and on a loaded
   machine it read "open", pressed nothing, and every check that followed was intercepted by the
   section's own head until the test ran out of its sixty seconds. It is the same race the
   sub-track file had, and it is fixed the same way: ask the section, press it when it says
   closed, and wait for it to say open. */
const providerHead = (page: any) =>
  page.locator('button.hyt-facet-head[aria-controls="search-facet-body-provider"]');

async function openRail(page: any) {
  const toggle = page.getByRole('button', { name: 'Filters', exact: true });
  if (await toggle.isVisible().catch(() => false) && (await toggle.getAttribute('aria-expanded')) !== 'true') {
    await toggle.click();
    await expect(toggle, 'the Filters button opens the rail').toHaveAttribute('aria-expanded', 'true', { timeout: 20000 });
  }
  await expect(providerHead(page), 'the provider section is a row that opens').toBeVisible({ timeout: 20000 });
  if ((await providerHead(page).getAttribute('aria-expanded')) !== 'true') await providerHead(page).click();
  await expect(providerHead(page), 'the provider section is open').toHaveAttribute('aria-expanded', 'true', { timeout: 20000 });
  await expect(providerRows(page).first()).toBeVisible({ timeout: 20000 });
}
/* Visibility, not the hidden attribute: the row draws itself with display:grid, which beats the
   browser's rule for [hidden], so a filter that only sets the attribute leaves every row painted.
   That is exactly the bug this spec caught in its first version - the counts were right and the
   list had not moved - so every assertion here reads whether the row is actually on screen. */
const visibleRows = (page: any) => page.locator('[data-facet="provider"] .hyt-facet-check:visible');

test('the provider facet can be searched, and clearing the box puts the whole list back', async ({ page }) => {
  await page.goto('/pages/search.html');
  await openRail(page);
  const rows = providerRows(page);
  const total = await rows.count();
  expect(total, 'the provider list is the long one this input exists for').toBeGreaterThan(100);

  const find = page.locator('[data-facet-find="provider"] input');
  await expect(find).toBeVisible();
  await expect(find).toHaveAttribute('placeholder', 'Find a provider');

  await find.fill('harvard');
  await expect.poll(() => visibleRows(page).count()).toBeGreaterThan(0);
  const narrowed = await visibleRows(page).count();
  expect(narrowed, 'a word narrows the list').toBeLessThan(total);
  const names = await visibleRows(page).evaluateAll((els: Element[]) => els.map((el) => String(el.textContent).toLowerCase()));
  expect(names.every((n) => n.includes('harvard')), 'every row left matches what was typed').toBe(true);

  await find.fill('');
  await expect.poll(() => visibleRows(page).count()).toBe(total);
});

test('a ticked provider is never hidden, and three ticks still apply while the box hides two', async ({ page }) => {
  await page.goto('/pages/search.html');
  await openRail(page);
  const rows = providerRows(page);
  const boxes = page.locator('[data-facet="provider"] input[type="checkbox"]');

  /* three providers, each applied in turn so the facet has rebuilt at least twice by the end */
  for (const i of [0, 1, 2]) {
    await boxes.nth(i).check();
    await expect(page.locator('[data-facet="provider"] input[type="checkbox"]:checked')).toHaveCount(i + 1);
  }
  const picked = await page.locator('[data-facet="provider"] .hyt-facet-check:has(input:checked)')
    .evaluateAll((els: Element[]) => els.map((el) => ({
      name: String((el.querySelector('.hyt-facet-check-name') || el).textContent).trim(),
      count: Number(String((el.querySelector('.hyt-facet-check-count') || { textContent: '0' }).textContent).replace(/[^\d]/g, '')),
    })));
  expect(picked.length).toBe(3);
  const chosen = picked.map((p) => p.name);
  const expected = picked.reduce((sum, p) => sum + p.count, 0);
  expect(expected, 'the three providers each have courses to add up').toBeGreaterThan(2);

  /* type the first six characters of the first choice: it matches one of the three */
  const find = page.locator('[data-facet-find="provider"] input');
  await find.fill(chosen[0].slice(0, 6));

  /* the two the box does not match are still on screen, because they are ticked */
  for (const name of chosen) {
    const row = page.locator('[data-facet="provider"] .hyt-facet-check', { hasText: name }).first();
    await expect(row, `the ticked provider "${name}" stays visible`).toBeVisible();
    await expect(row.locator('input')).toBeChecked();
  }

  /* and all three are applied together: the count line is the sum of the three providers' own
     counts, not the count of whichever one the box happens to match */
  const countLine = page.locator('.hyt-filter-head-count').first();
  const results = Number((await countLine.textContent() || '').replace(/[^\d]/g, ''));
  expect(results, 'three ticked providers are applied together').toBe(expected);

  /* the box kept what was typed across the rebuilds the ticks caused */
  await expect(find).toHaveValue(chosen[0].slice(0, 6));
});

test('a box that matches nothing says so in a sentence instead of going quietly empty', async ({ page }) => {
  await page.goto('/pages/search.html');
  await openRail(page);
  const find = page.locator('[data-facet-find="provider"] input');
  await find.fill('zzzz-nothing-here');
  await expect.poll(() => visibleRows(page).count()).toBe(0);
  const note = page.locator('[data-facet-none]');
  await expect(note).toBeVisible();
  await expect(note).toContainText('No provider in this list matches');
  await expect(note).toContainText('Clear the box to see them all');
  await find.fill('');
  await expect(note).toHaveCount(0);
});

test('the Students entry says what it holds before it is pressed', async ({ page }) => {
  await page.goto('/pages/search.html');
  const students = page.locator('#tab-count-students');
  await expect(students).toBeVisible({ timeout: 20000 });
  /* signed out there is nothing to count; it says so in the list rather than after the press */
  await expect(students).toHaveText('sign in');
  await expect(page.locator('#hyt-search-tab-students')).toContainText('Students (sign in)');
});
