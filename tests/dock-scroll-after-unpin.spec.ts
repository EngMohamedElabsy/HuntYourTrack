import { test, expect, Page } from '@playwright/test';

/* The dock's row scrolls when it holds more than the screen shows, and a control that changes
   what the row holds decides where the row is looking. Unpinning a destination leaves a shorter
   row; it used to stay scrolled to wherever the pin had put it, so the first destinations were off
   the left edge until the person dragged back. */

const LITE = 'http://127.0.0.1:4322';
const DEMO_PASSWORD = 'HuntYourTrack2026!';

async function signInAsStudent(page: Page) {
  await page.goto(`${LITE}/pages/auth.html?api=${LITE}`);
  await page.fill('#login-email', 'student@huntyourtrack.local');
  await page.fill('#login-password', DEMO_PASSWORD);
  await page.click('#login-submit-btn');
  await page.waitForFunction(() => !!(sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token')), null, { timeout: 20000 });
}

const rowState = (page: Page) => page.evaluate(() => {
  const track = document.querySelector('.hyt-dock-track');
  const first = document.querySelector('.hyt-dock-tile');
  if (!track || !first) return null;
  const t = track.getBoundingClientRect();
  const f = first.getBoundingClientRect();
  return {
    scrollLeft: Math.round(track.scrollLeft),
    firstTileOffset: Math.round(f.left - t.left),
    tiles: document.querySelectorAll('.hyt-dock-tile').length,
    scrollable: track.scrollWidth > track.clientWidth + 1,
  };
});

for (const w of [375, 390]) {
test(`unpinning a destination leaves the row at its start, at ${w}`, async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: 844 }, hasTouch: true });
  const page = await ctx.newPage();
  await signInAsStudent(page);
  await page.goto(`${LITE}/pages/courses.html?api=${LITE}`);
  await page.waitForTimeout(6000);

  const start = await rowState(page);
  expect(start, 'the dock is drawn').not.toBeNull();
  /* Whether the row is wider than the screen depends on how many destinations the account holds
     and how long their labels are, not on the dock working: a shorter row fits, nothing can
     scroll, and the property this file holds cannot be exercised. Skip with the measurement
     rather than assert a size the page is allowed to be. */
  test.skip(!start!.scrollable, 'the dock row fits this screen, so there is no scroll to leave at its start');
  expect(start!.scrollLeft, 'a fresh row starts at its start').toBe(0);

  // pin a destination that is not on the dock yet
  await page.locator('#hyt-dock .hyt-dock-all').click({ force: true });
  await page.waitForTimeout(600);
  const key = await page.evaluate(() => {
    const onDock = new Set([...document.querySelectorAll('#hyt-dock .hyt-dock-tile')].map((a) => (a.getAttribute('aria-label') || '').trim()));
    const row = [...document.querySelectorAll('.hyt-dock-sheet-row')].find((r) => {
      const pin = r.querySelector('.hyt-dock-pin');
      const label = (r.querySelector('.hyt-dock-sheet-label') || {}).textContent || '';
      return pin && pin.getAttribute('aria-pressed') === 'false' && !onDock.has(label.trim());
    });
    return row ? row.getAttribute('data-key') : null;
  });
  expect(key, 'a destination exists that is not on the dock').toBeTruthy();

  await page.locator(`.hyt-dock-sheet-row[data-key="${key}"] .hyt-dock-pin`).click({ force: true });
  await page.waitForTimeout(900);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  const pinned = await rowState(page);
  expect(pinned!.tiles, 'the pinned destination arrived').toBe(start!.tiles + 1);
  expect(pinned!.scrollLeft, 'a pin brings its arrival into view').toBeGreaterThan(0);

  // now unpin it
  await page.locator('#hyt-dock .hyt-dock-all').click({ force: true });
  await page.waitForTimeout(600);
  await page.locator(`.hyt-dock-sheet-row[data-key="${key}"] .hyt-dock-pin`).click({ force: true });
  await page.waitForTimeout(900);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);

  const after = await rowState(page);
  // eslint-disable-next-line no-console
  console.log('ROW ' + JSON.stringify({ start, pinned, after }));
  expect(after!.tiles, 'the destination left again').toBe(start!.tiles);
  expect(after!.scrollLeft, 'the row goes back to its start when the row gets shorter').toBe(0);
  expect(after!.firstTileOffset, 'the first tile is against the row edge, not off it').toBe(0);

  await ctx.close();
});
}
