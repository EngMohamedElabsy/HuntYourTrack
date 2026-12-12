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
    /* A session, not a token with nothing behind it.
     *
     * This fixture used to write hyt_token by hand and stop there. On the demo path that is a
     * token the store does not know: the page draws "signed in" from the cached account object
     * while every account call answers 401, so api.js reconciles the two at boot and clears it.
     * The page then loaded signed out, the save never reached the server, and this spec failed
     * on the assertion it exists for - a true failure of a fixture that was lying about being
     * signed in, not of the page. The row below is the shape local-api.js writes at sign-in, so
     * the page is signed in for the reason a real one is, and the refusal below is the only
     * thing the spec has to arrange. */
    const user = {
      id: 'spec-student',
      numericId: 1,
      email: 'student@huntyourtrack.local',
      name: 'Student',
      role: 'student',
      createdAt: '2026-01-01T00:00:00.000Z',
      lastLoginAt: '2026-01-01T00:00:00.000Z',
      salt: 'spec-salt',
      hash: 'spec-hash'
    };
    const account = { email: user.email, name: user.name, role: user.role };
    localStorage.setItem('hyt_demo_v1', JSON.stringify({
      version: 1,
      users: [user],
      sessions: [{ token: 'test-token', userId: user.id, createdAt: user.createdAt, label: 'the spec' }],
      saves: [],
      applications: [],
      follows: [],
      roadmaps: [],
      postings: [],
      seq: { user: 1, save: 0, application: 0, follow: 0, posting: 0 }
    }));
    localStorage.setItem('hyt_token', 'test-token');
    localStorage.setItem('hyt_mock_user', JSON.stringify(account));
    localStorage.setItem('hyt_session_user', JSON.stringify(account));
    localStorage.setItem('hyt_user', JSON.stringify(account));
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
