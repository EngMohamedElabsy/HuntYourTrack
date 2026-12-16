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
    if (url.includes('/saves')) return json({ saves: [] });
    return json({});
  });

  await page.goto('/pages/student.html');
  // while the read is in flight the tile is a dash: a zero here would be a number nobody measured
  await expect(page.locator('#kpi-applied-count')).toHaveText('—');
  // and when the empty list arrives, the page knows the answer. The dash above is a placeholder
  // and carries no settled marker; the zero does, so these reads wait for the figure the page
  // means instead of matching the animation's first frame.
  await waitForFigureSettled(page, '#kpi-applied-count');
  await waitForFigureSettled(page, '#kpi-saved-count');
  await expect(page.locator('#kpi-applied-count')).toHaveText('0', { timeout: 15000 });
  await expect(page.locator('#kpi-saved-count')).toHaveText('0', { timeout: 15000 });
  await expect(page.locator('#student-applications-list')).toContainText(/no applications yet/i);
});

test('a failed read is a dash with a sentence, never a zero', async ({ page }) => {
  await signIn(page);
  await page.route('**/api/v1/**', async (route) => {
    const url = route.request().url();
    const json = (body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.includes('/auth/me')) return json(Object.assign({ user: STUDENT }, STUDENT));
    if (url.includes('/applications')) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'applications unavailable' }) });
    if (url.includes('/saves')) return json({ saves: [] });
    return json({});
  });

  await page.goto('/pages/student.html');
  await expect(page.locator('#kpi-applied-count')).toHaveText('—', { timeout: 15000 });
  /* The ladder is six attempts across about twenty-two seconds now, so the sentence that says the
     read failed lands well after the five-second expect default. The dash is asserted above
     without waiting, because it is the state from first paint onward. */
  await expect(page.locator('#student-applications-list')).toContainText(/could not be read/i, { timeout: 35000 });
  // it must still be a dash after every retry has given up, not just during the first one
  await page.waitForTimeout(3000);
  await expect(page.locator('#kpi-applied-count')).toHaveText('—');
});
