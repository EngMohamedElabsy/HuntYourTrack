import { test, expect, Page, Route } from '@playwright/test';

/* Card images are hotlinked from the providers' own sites, so a blocked or dead image is
 * ordinary. Two things have to hold: the inline onerror handler must not throw, and it
 * must not throw when the grid is re-rendered underneath it while the request is still in
 * flight, which is the state where the handler reads a parent that is no longer there.
 *
 * Nothing here waits on a third-party host or on a slow network. Every image request is
 * held at the route layer and failed on purpose, after the re-render where the test is
 * about re-rendering, so the page state is the same on every run and on every machine. */

const BASE = 'http://127.0.0.1:4321';

async function holdImages(page: Page): Promise<Route[]> {
  const held: Route[] = [];
  await page.route('**/*', (route: Route) => {
    const request = route.request();
    if (request.resourceType() !== 'image') return route.continue();
    held.push(route);
    // neither fulfilled nor failed: the request stays in flight until the test releases it
    return undefined as unknown as void;
  });
  return held;
}

/* The grid can contain img elements before their requests reach the route handler: src is set after
 * the node is appended, and lazy loading defers the fetch. Asserting on held.length straight after
 * the grid shows an image therefore races the route layer - on a loaded CI runner the assertion can
 * run inside that gap and fail with "no image was held" while nothing is wrong with the page. Wait
 * for the first held request instead, and still fail loudly if none ever arrives, because a test
 * that passes when nothing was blocked proves nothing. */
async function waitForHeld(held: Route[], page: Page, timeoutMs = 10000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (held.length === 0 && Date.now() < deadline) {
    await page.waitForTimeout(50);
  }
  expect(held.length, 'no image was held, so this test would prove nothing').toBeGreaterThan(0);
}

test('a card image that fails after the grid re-renders throws nothing', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  const held = await holdImages(page);
  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => {
    const grid = document.getElementById('opportunities-catalog-container');
    return !!grid && grid.querySelectorAll('img').length > 0;
  }, null, { timeout: 20000 });

  await waitForHeld(held, page);

  // re-render the grid: the images whose requests are still held are now detached nodes
  await page.evaluate(() => {
    window.hytOpportunities.renderCatalog('opportunities-catalog-container');
  });
  await page.waitForTimeout(300);

  for (const route of held) {
    await route.abort('failed').catch(() => {});
  }
  await page.waitForTimeout(700);

  expect(errors).toEqual([]);
});

test('a card image that fails while the page stands still throws nothing', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  const held = await holdImages(page);
  await page.goto(BASE + '/pages/courses.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => {
    const grid = document.getElementById('courses-results-grid');
    return !!grid && grid.querySelectorAll('img').length > 0;
  }, null, { timeout: 20000 });
  await waitForHeld(held, page);

  for (const route of held) {
    await route.abort('failed').catch(() => {});
  }
  await page.waitForTimeout(700);

  expect(errors).toEqual([]);
});
