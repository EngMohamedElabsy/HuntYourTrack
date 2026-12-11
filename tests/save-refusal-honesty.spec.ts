import { test, expect } from '@playwright/test';

/* A save the server refuses must not stay saved in the page.
 *
 * The card paints the bookmark before the account answers, which is fine while the answer is on
 * its way. What is not fine is keeping it after a refusal: the button stayed filled, the saved
 * grid kept the id and the toast had already said "saved", so the page showed a save the server
 * never heard of. The API refuses an unknown target with a 404 now (POST /saves, POST
 * /applications), so this is reachable rather than theoretical.
 *
 * The store is loaded by index.html; the server object is replaced here with one that refuses,
 * which is the same shape a 404 arrives in (an Error with a status and the server's sentence).
 */
test('a save the server refuses is undone in the page, not just reported', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('hyt_token', 'test-token');
    localStorage.setItem('hyt_user', JSON.stringify({ email: 'student@huntyourtrack.local', name: 'Student', role: 'student' }));
  });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.HYT_CATALOG && typeof window.HYT_CATALOG.toggleFavorite === 'function');

  const result = await page.evaluate(async () => {
    const store = window.HYT_CATALOG;
    const id = 'course-does-not-exist-' + Date.now();
    const events: Array<Record<string, unknown>> = [];
    window.addEventListener('hyt:serverSaveFailed', (e: Event) => events.push((e as CustomEvent).detail));
    window.HYT_API_REQUIRED.off = () => false;
    window.HYT_SERVER = {
      on: () => true,
      saves: {
        add: () => Promise.reject(Object.assign(new Error('Course not found.'), { status: 404 })),
        list: () => Promise.resolve([]),
        remove: () => Promise.resolve(null),
      },
    };
    const added = store.toggleFavorite('course', id);
    const painted = store.isFavorite('course', id);
    await new Promise((resolve) => setTimeout(resolve, 100));
    return { added, painted, after: store.isFavorite('course', id), events, id };
  });

  expect(result.added).toBe(true);
  expect(result.painted, 'the card paints the save before the account answers').toBe(true);
  expect(result.after, 'and undoes it when the account refuses').toBe(false);
  expect(result.events.length, 'the refusal is still reported to the page').toBe(1);
  expect(String(result.events[0].message)).toContain('Course not found.');
});
