import { test, expect, type Page } from '@playwright/test';

/* The catalogue search folds Arabic spellings: أ and ا are one letter, ة and ه are one letter, and
 * a title carrying harakat matches the same title typed without them (catalog-store.js, ARABIC_FOLDS,
 * the same list the account-name rule applies). The fold is guarded on the term carrying Arabic
 * characters, and this spec is that guard's proof on the Latin side: nothing about a Latin search
 * changed when the fold arrived.
 *
 * The three answers below were measured on this build with the catalogue fully loaded - the count
 * line grows while rows are still arriving, so a figure read too early disagrees with itself from
 * one run to the next and would make this spec lie.
 *
 *   "ack"          0 matching, while 508 catalogue titles carry "ack" inside a word
 *                  (Black, Pack, Track, Hacking): a Latin term matches at the start of a word,
 *                  never inside one. A fold that fell through to a plain substring test would
 *                  answer 508 and more.
 *   "data" / "Data" the same number, 4,044: case is still the only thing case-folding ignores.
 *   "datascience"   0 against "data science" 2,844: the space is a word break in a course search.
 *                  The account-name rule removes whitespace outright (عبد الله is عبدالله), and
 *                  that part of it deliberately does not reach this search.
 */

const matchingCount = async (page: Page, query: string): Promise<number> => {
  await page.fill('#courses-q', query);
  await expect.poll(async () => {
    const line = await page.evaluate(() => {
      const node = [...document.querySelectorAll('[id*="count"], [class*="count"]')]
        .map(element => (element.textContent || '').replace(/\s+/g, ' ').trim())
        .filter(text => /matching/i.test(text))[0] || '';
      return node;
    });
    return /matching/i.test(line) ? line : '';
  }, { timeout: 20000 }).not.toBe('');
  const line = await page.evaluate(() => {
    const node = [...document.querySelectorAll('[id*="count"], [class*="count"]')]
      .map(element => (element.textContent || '').replace(/\s+/g, ' ').trim())
      .filter(text => /matching/i.test(text))[0] || '';
    return node;
  });
  const figure = line.match(/([\d,]+)\s*matching/i);
  expect(figure, `the page prints a matching count for ${query}: ${line}`).not.toBeNull();
  return Number(figure![1].replace(/,/g, ''));
};

test('a Latin search is answered the way it was before the Arabic fold', async ({ page }) => {
  await page.goto('/pages/courses.html');
  await page.waitForFunction(
    () => !!(window as any).HYT_CATALOG
      && typeof (window as any).HYT_CATALOG.catalogueLoaded === 'function'
      && (window as any).HYT_CATALOG.catalogueLoaded(),
    null,
    { timeout: 60000 },
  );

  /* The zero below is only meaningful because the catalogue really does carry the letters inside
     other words; this is that fact, read from the page's own rows rather than written down here. */
  const titlesCarryingAck = await page.evaluate(() => {
    const rows = (window as any).HYT_CATALOG.getAllCourses() || [];
    return rows.filter((row: any) => /ack/i.test(String(row.title || ''))).length;
  });
  expect(titlesCarryingAck, 'the catalogue holds titles with "ack" inside a word').toBeGreaterThan(100);

  expect(await matchingCount(page, 'ack'), 'a Latin term does not match inside a word').toBe(0);
  expect(await matchingCount(page, 'Data'), 'case never changes how many courses match').toBe(await matchingCount(page, 'data'));
  expect(await matchingCount(page, 'datascience'), 'a space is a word break, and it is not stripped').toBe(0);
  expect(await matchingCount(page, 'data science'), 'and the two words find courses on their own').toBeGreaterThan(0);
});
