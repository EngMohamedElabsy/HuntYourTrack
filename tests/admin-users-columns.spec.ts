import { test, expect } from '@playwright/test';
import { signIn } from './support/sign-in';

/* The console's People table, measured in a browser at 1280: no cell's content runs out of its own
 * column, and every header sits exactly over the cells it labels.
 *
 * The fault this catches was invisible to every alignment check. The ID column was sized for the
 * value a server account prints, "#1234", and the seats this browser keeps have no number and print
 * "Not recorded": 99px of text in an 84px cell. Measured before the fix at 1280, the cell was
 * 132-216 and its text 148-231, so the value ran straight into the first line of the name beside it
 * and both rows read as one string, "Not recordedNour Hassan". Header and cell lined up perfectly
 * the whole time, which is why a check of x and width passed on it.
 *
 * So the assertion is about the content, not the grid: a cell whose scrollWidth is wider than its
 * clientWidth is a cell whose text is drawn outside the column it belongs to.
 */

const TABLE = 'table.hyt-users-table';

test('no cell in the People table draws its content outside its column', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await signIn(page, 'youssef.kamal@example.com');
  await page.goto('/pages/admin.html#people');
  await expect(page.locator(TABLE + ' tbody tr').first()).toBeVisible({ timeout: 60000 });

  const overflowing = await page.evaluate((sel) => {
    const table = document.querySelector(sel);
    if (!table) return [{ label: '(no table)', text: 'the People table is not on the page' }];
    return Array.from(table.querySelectorAll('tbody td')).filter((cell) => cell.scrollWidth > cell.clientWidth + 1)
      .map((cell) => ({
        label: cell.getAttribute('data-label') || '(unlabelled)',
        text: (cell.textContent || '').trim().slice(0, 40),
        cellWidth: cell.clientWidth,
        contentWidth: cell.scrollWidth,
      }));
  }, TABLE);
  expect(overflowing, 'cells whose text is wider than the column it is drawn in: ' + JSON.stringify(overflowing)).toEqual([]);

  const misaligned = await page.evaluate((sel) => {
    const table = document.querySelector(sel) as HTMLTableElement;
    const heads = Array.from(table.querySelectorAll('thead th')) as HTMLElement[];
    const cells = Array.from((table.querySelector('tbody tr') as HTMLTableRowElement).children) as HTMLElement[];
    return heads.map((h, i) => ({
      label: (h.textContent || '').trim(),
      headerLeft: Math.round(h.getBoundingClientRect().left),
      headerWidth: Math.round(h.getBoundingClientRect().width),
      cellLeft: cells[i] ? Math.round(cells[i].getBoundingClientRect().left) : null,
      cellWidth: cells[i] ? Math.round(cells[i].getBoundingClientRect().width) : null,
    })).filter((c) => c.cellLeft === null || Math.abs(c.headerLeft - c.cellLeft) > 1 || Math.abs(c.headerWidth - c.cellWidth) > 1);
  }, TABLE);
  expect(misaligned, 'headers that do not sit over their own column: ' + JSON.stringify(misaligned)).toEqual([]);

  await page.locator(TABLE).screenshot({ path: 'test-results/people-table-1280.png' });
});
