import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN } from './support/sign-in';

/* The console's People table is ordered by its column headers, and by nothing else.
 *
 * The table used to carry a select in its bar - "Order: name A → Z", "Order: newest joined" - and
 * the headers were plain text. Adding an arrow to a header beside that select would have given the
 * console two producers of one order, which is the shape that produced three tables that disagreed.
 * So the select is gone and the headers are the control.
 *
 * What is measured here, in a browser at 1280 against the lite stack: there is exactly one ordering
 * control, pressing a header orders the rows by that column and says so in aria-sort, pressing it
 * again turns the order round, and the order survives the redraw the console makes when the account
 * list lands - which is what would otherwise leave an arrow pointing at an order the rows do not
 * have.
 */

const TABLE = 'table.hyt-users-table';

const rowText = async (page: any) => page.evaluate((sel: string) => {
  const rows = Array.from(document.querySelectorAll(sel + ' tbody tr')) as HTMLElement[];
  return rows.map((r) => ((r.querySelector('td[data-label="User"] .user-name') as HTMLElement) || { textContent: '' }).textContent!.trim());
}, TABLE);

const sortOf = async (page: any, key: string) => page.evaluate(([sel, k]) => {
  const btn = document.querySelector(sel + ' [data-users-sort="' + k + '"]');
  const th = btn ? btn.closest('th') : null;
  return th ? th.getAttribute('aria-sort') : null;
}, [TABLE, key] as const);

test('the headers are the one ordering control, and the order survives a redraw', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await signIn(page, 'youssef.kamal@example.com');
  /* The accounts table is the People table on the People & Catalog page now, not a page of its
     own: the console opens on it (its People tab is the one the section opens with), and
     #people is the People & Access page, which holds the seats and the provision form. This
     address used to be #people, and the table it means moved; the spec follows the table. */
  await page.goto(LITE_ORIGIN + '/pages/admin.html#catalog');
  await expect(page.locator('.hyt-cat-view-tab[data-view="people"]')).toHaveAttribute('aria-selected', 'true');
  /* The table draws a sentence in a row of its own while the account list is on its way - "Reading
     the account list from the server..." - so "the first row is visible" is true before any
     account is in the table, and this spec then read one row that was that sentence. It waits for
     a name cell instead: the row this spec measures is a person. */
  await expect(page.locator(TABLE + ' tbody tr td[data-label="User"] .user-name').first())
    .toBeVisible({ timeout: 60000 });

  /* one control, and it is not a select in the bar */
  await expect(page.locator('#admin-users-sort')).toHaveCount(0);

  /* the default is the name, ascending, and the header says so */
  expect(await sortOf(page, 'user')).toBe('ascending');
  const byName = await rowText(page);
  expect(byName.length, 'the table holds no rows, so nothing here is proved').toBeGreaterThan(1);
  const sortedNames = [...byName].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  expect(byName, 'the table does not open in name order: ' + JSON.stringify(byName)).toEqual(sortedNames);

  /* The ID column is a control of the same kind, and nothing else presses it: if its key fell out
     of the table's own list, the header would be inert and the suite would stay green. Press it,
     read the order back off the numbers the cells print, and leave the table on the name for the
     rest of the spec. A seat with no number prints an empty cell, so the empty ones are dropped
     rather than counted as zero. */
  await page.locator(TABLE + ' [data-users-sort="id"]').click();
  await expect.poll(async () => sortOf(page, 'id')).toBe('ascending');
  const idNumbers = await page.evaluate((sel: string) => {
    const rows = Array.from(document.querySelectorAll(sel + ' tbody tr')) as HTMLElement[];
    return rows.map((r) => {
      const cell = r.querySelector('td[data-label="ID"]');
      const text = cell ? cell.textContent!.trim() : '';
      return text === '' ? null : Number(text);
    });
  }, TABLE);
  const numbered = idNumbers.filter((n): n is number => n !== null);
  expect(numbered.length, 'the ID column prints no number, so its order proves nothing').toBeGreaterThan(1);
  expect(numbered, 'the ID column does not open in number order: ' + JSON.stringify(idNumbers))
    .toEqual([...numbered].sort((a, b) => a - b));
  expect(await sortOf(page, 'user'), 'two headers claim the order at once').toBe('none');
  await page.locator(TABLE + ' [data-users-sort="user"]').click();
  await expect.poll(async () => sortOf(page, 'user')).toBe('ascending');

  /* the arrow moves to the column that was pressed, and only one column claims it */
  await page.locator(TABLE + ' [data-users-sort="joined"]').click();
  await expect.poll(async () => sortOf(page, 'joined')).toBe('ascending');
  expect(await sortOf(page, 'user'), 'two headers claim the order at once').toBe('none');

  /* pressing the name header turns the order round, and the rows really turn: the join date is
     "Not recorded" on every account this stack holds, so it is the name column that can show a
     reversal - which is also the column the table opens on. */
  await page.locator(TABLE + ' [data-users-sort="user"]').click();
  await expect.poll(async () => sortOf(page, 'user')).toBe('ascending');
  const ascending = await rowText(page);
  await page.locator(TABLE + ' [data-users-sort="user"]').click();
  await expect.poll(async () => sortOf(page, 'user')).toBe('descending');
  const descending = await rowText(page);
  /* The order is checked as an order, not as the reverse of a list. The table shows one page of
     eight, so the descending page is the LAST eight names turned round, not the first eight
     reversed: on a stack holding more than eight accounts the reversal assertion went red while
     the table was doing exactly what its arrow said. Measured on this build with eleven accounts -
     ascending page one ended at "Paged Proof 4" and the descending page began at "Youssef Kamal" -
     and the same assertion passes on the five-account state the suite seeds, which is why it was
     chronic in one shard and green everywhere else.
     What is asserted instead: each page is in the order the arrow claims, and the turn is real -
     the first row of the descending page is not the first row of the ascending one. */
  const byNameAsc = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' });
  expect(ascending, 'the ascending page is not in name order: ' + JSON.stringify(ascending))
    .toEqual([...ascending].sort(byNameAsc));
  expect(descending, 'the descending page is not in reverse name order: ' + JSON.stringify(descending))
    .toEqual([...descending].sort((a, b) => byNameAsc(b, a)));
  expect(descending[0], 'the second press did not turn the order: ' + JSON.stringify(descending))
    .not.toBe(ascending[0]);

  /* the console redraws when the account list lands: the order and the arrow have to survive it */
  await page.evaluate(() => (window as any).renderAdminUsersTable());
  await page.waitForTimeout(200);
  expect(await sortOf(page, 'user'), 'the redraw lost the arrow').toBe('descending');
  expect(await rowText(page), 'the redraw came back in another order than the arrow says').toEqual(descending);
});
