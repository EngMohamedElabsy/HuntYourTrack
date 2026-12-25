import { expect, Page } from '@playwright/test';

/* Adding a course through the page's own search box, and knowing which record it was.
 *
 * The search box is the product surface several cases are about, so they have to use it - but they
 * used to take whatever the first hit happened to be and then assert on a count, which makes the
 * case a claim about the catalogue's contents rather than about the page: a term the catalogue stops
 * answering for left fewer boxes and the case went red on data that had got smaller, not on a page
 * that had done anything wrong.
 *
 * So the box is still the surface, and the record is named: this clicks hits and returns the ids it
 * clicked, in order. A case then asserts on the ids it added. If the terms below run out before the
 * case has the boxes it needs, the catalogue cannot supply that many courses at all, and the caller
 * fails naming that instead of measuring a smaller board as if it were the arrangement.
 */

export const SEARCH_TERMS = [
  'python', 'design', 'marketing', 'data', 'management',
  'writing', 'security', 'cloud', 'finance', 'health',
];

/** Click one hit per term until `want` distinct courses have been added. Returns the ids clicked. */
export async function addCoursesBySearch(
  page: Page,
  want: number,
  opts: { terms?: string[]; afterEach?: () => Promise<void> } = {},
): Promise<string[]> {
  const terms = opts.terms || SEARCH_TERMS;
  const added: string[] = [];
  for (const term of terms) {
    if (added.length >= want) break;
    /* typed, not filled: the box searches as the reader types, and a value set in one go is not the
       same event the page listens for (measured: fill left the results box empty) */
    const q = page.locator('#hyt-rm-q');
    await q.click();
    await q.fill('');
    await q.pressSequentially(term, { delay: 30 });
    const hits = page.locator('#hyt-rm-results .hyt-rm-hit');
    /* WAIT FOR HITS, AND DO NOT READ THE "NOTHING FOUND" LINE AS THE ANSWER. The box prints that line
       while the catalogue is still arriving, so a helper that accepted it moved on with nothing on a
       page that was about to answer: measured at phone width, the case added no box and reported the
       catalogue empty. Each term gets a bounded wait for hits; a term that never answers is skipped
       and the next one is tried. */
    const answered = await expect.poll(async () => hits.count(), { timeout: 8000 })
      .toBeGreaterThan(0).then(() => true).catch(() => false);
    if (!answered) continue;
    const count = await hits.count();
    for (let i = 0; i < count && added.length < want; i += 1) {
      const id = await hits.nth(i).getAttribute('data-add');
      if (!id || added.indexOf(id) >= 0) continue;
      await hits.nth(i).click();
      added.push(id);
      if (opts.afterEach) await opts.afterEach();
      break;
    }
  }
  return added;
}
