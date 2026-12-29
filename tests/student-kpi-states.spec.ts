import { test, expect } from '@playwright/test';
import { waitForFigureSettled } from './count-settled';

/* A count has three honest states, and the dashboard's tiles are where getting it wrong is
 * invisible.
 *
 * `#kpi-applied-count` shipped a typed 0, then a ternary whose dash rule covered loading and
 * failed but not idle - so a student with one application read "0 applied" for three seconds
 * before it flipped to "1". The fix must not overshoot in the other direction either: a dash
 * that survives a successful read of an empty list is the page refusing to state a fact it has.
 *
 * So the two cases sit side by side here:
 *   - the read answers with an empty list: the page KNOWS the answer, and it is 0;
 *   - the read fails: the page does not know, and it says so in words next to the dash.
 * The first case also holds the moment before the answer: while the read is in flight the tile
 * is a dash, never a zero.
 *
 * The API is stubbed at the network boundary. That is deliberate: the subject is what the page
 * does with each answer, not whether the server can produce one.
 */

const STUDENT = { id: 'u1', name: 'Student One', email: 'student1@huntyourtrack.local', role: 'student' };

async function signIn(page: import('@playwright/test').Page) {
  await page.addInitScript((user) => {
    localStorage.setItem('hyt_token', 'aaa.bbb.ccc');
    localStorage.setItem('hyt_session_user', JSON.stringify(user));
  }, STUDENT);
}

test('a known empty list is 0, not a dash', async ({ page }) => {
  await signIn(page);
  await page.route('**/api/v1/**', async (route) => {
    const url = route.request().url();
    const json = (body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.includes('/auth/me')) return json(Object.assign({ user: STUDENT }, STUDENT));
    if (url.includes('/applications')) {
      await new Promise((r) => setTimeout(r, 1200));
      return json({ applications: [] });
    }
    if (url.includes('/saves')) {
      await new Promise((r) => setTimeout(r, 1200));
      return json({ saves: [] });
    }
    return json({});
  });

  await page.goto('/pages/student.html');
  /* The band that carried #kpi-saved-count and #kpi-applied-count was retired, and the figures
     moved into #sf-figures, the row student-frame.js draws (Saved, Roadmaps, CV overlap, Badges).
     Saved is #sf-figure-total-saved there. Applications has no figure of its own any more - it is
     a section of the page, and the sentence under its heading is what says the account holds none
     - so the same fact is asserted against the row for Saved and against the list for Applications.
     The rule itself is unchanged: while the read is in flight the figure is a dash, never a zero
     nobody measured, and a read that answers with an empty list is a 0. */
  await expect(page.locator('#sf-figure-total-saved')).toHaveText('—');
  await expect(page.locator('#sf-figure-total-saved')).toHaveText('0', { timeout: 15000 });
  await expect(page.locator('#student-applications-list')).toContainText(/no applications yet/i);
});

test('a failed read is a dash with a sentence, never a zero', async ({ page }) => {
  await signIn(page);
  await page.route('**/api/v1/**', async (route) => {
    const url = route.request().url();
    const json = (body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.includes('/auth/me')) return json(Object.assign({ user: STUDENT }, STUDENT));
    if (url.includes('/applications')) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'applications unavailable' }) });
    if (url.includes('/saves')) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'saves unavailable' }) });
    return json({});
  });

  await page.goto('/pages/student.html');
  /* The band is retired; the figure that survives a failed read is Saved, in #sf-figures. Both
     reads fail in this test, so the figure is the one that shows what the page does when it does
     not know: a dash, and never a zero. Applications has no figure any more, and its section is
     where the sentence about the failed read is. */
  await expect(page.locator('#sf-figure-total-saved')).toHaveText('—', { timeout: 15000 });
  await expect(page.locator('#student-applications-list')).toContainText(/could not be read/i);
  // it must still be a dash after every retry has given up, not just during the first one
  await page.waitForTimeout(3000);
  await expect(page.locator('#sf-figure-total-saved')).toHaveText('—');
});

/* The figure row a student actually reads is #sf-figures, drawn by student-frame.js. Its saved
 * card used to answer a failed read with a confident 0: api() resolves null for a failed read,
 * readState turned null into [], and the card printed the length of a list nobody had received.
 * A zero there is the page saying "you have saved nothing" on behalf of a server that never
 * answered, and it stayed that way for as long as the page was open.
 *
 * What is asserted: the figure stays a dash, and the card is otherwise exactly the card it draws
 * on any other load - same geometry, same empty caption, no control. The read heals itself on the
 * next visit; nothing about the failure is drawn.
 */
test('a failed saved-items read leaves a dash, not a zero', async ({ page }) => {
  /* The read is retried for about twenty-two seconds before it is called failed, so this case
     sits through the ladder on purpose rather than shortening the wait the product ships. */
  test.setTimeout(150_000);
  await signIn(page);

  let savesFail = true;
  await page.route('**/api/v1/**', async (route) => {
    const url = route.request().url();
    const json = (body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.includes('/auth/me')) return json(Object.assign({ user: STUDENT }, STUDENT));
    if (url.includes('/saves/summary')) return json({});
    if (url.includes('/saves')) {
      if (savesFail) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'saves unavailable' }) });
      return json({ saved: [{ id: 's1', item_type: 'course' }] });
    }
    if (url.includes('/applications')) return json({ applications: [] });
    return json({});
  });

  await page.goto('/pages/student.html');
  const card = page.locator('#sf-figures .hyt-kpi-card').first();
  await expect(card).toBeVisible();

  // While the read is still being retried the figure is a dash, never a zero.
  await expect(card.locator('.hyt-kpi-value')).toHaveText('—');

  // It stays a dash after the ladder gives up, and the card is otherwise untouched.
  await page.waitForTimeout(26000);
  await expect(card.locator('.hyt-kpi-value')).toHaveText('—');
  await expect(card.locator('.hyt-kpi-caption')).toHaveText('');
  await expect(card.locator('button')).toHaveCount(0);
  const healthy = await page.locator('#sf-figures .hyt-kpi-card').nth(1).boundingBox();
  const failed = await card.boundingBox();
  /* Half a pixel, not equality: the figures grid is repeat(4, minmax(0, 1fr)), so at 1440 each of
     the four tracks is 306.140625px and the browser rounds each track to a device pixel on its own.
     Two cards in one grid therefore differ by a rounding unit - measured 306.140625 against 306.125,
     one sixty-fourth of a pixel - while nothing about the card, its read or its caption is different.
     The tolerance is a rounding unit and not a layout disagreement: a real geometry change is a
     whole pixel or more and still fails here, so do not tighten this back to equality. */
  const near = (a?: number, b?: number) => Math.abs((a ?? 0) - (b ?? 0)) <= 0.5;
  expect(near(failed?.height, healthy?.height), `the failed card is the height of its neighbour: ${failed?.height} against ${healthy?.height}`).toBe(true);
  expect(near(failed?.width, healthy?.width), `the failed card is the width of its neighbour: ${failed?.width} against ${healthy?.width}`).toBe(true);

  /* And the next visit heals it: the same read, answering this time, puts the number back. */
  savesFail = false;
  await page.reload();
  await expect(card.locator('.hyt-kpi-value')).toHaveText('1', { timeout: 20000 });
  /* The Saved figure is one number and carries no split under it: "1 course" was the count per
     kind, which belongs to My Track and the Saved page (his correction of 29 December). The
     caption is empty on purpose, and this holds that rather than dropping the line, so a split
     line coming back to this card is caught here. */
  await expect(card.locator('.hyt-kpi-caption')).toHaveText('');
});

