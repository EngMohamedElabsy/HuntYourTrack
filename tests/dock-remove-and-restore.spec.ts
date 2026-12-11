import { test, expect, Page } from '@playwright/test';

/* A destination can be removed entirely: off the dock, out of the sheet's own list, and listed in a
   Removed group at the bottom of the same sheet with the control that puts it back. A removal with
   no way back is a demo that breaks the moment somebody presses it, and a removal that the defaults
   reintroduce on the next load is not a removal at all. Restoring returns the destination to its
   own place in the order, not to the end. */

const LITE = 'http://127.0.0.1:4322';
const DEMO_PASSWORD = 'HuntYourTrack2026!';

async function signInAsStudent(page: Page) {
  await page.goto(`${LITE}/pages/auth.html?api=${LITE}`);
  await page.fill('#login-email', 'student@huntyourtrack.local');
  await page.fill('#login-password', DEMO_PASSWORD);
  await page.click('#login-submit-btn');
  await page.waitForFunction(() => !!(sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token')), null, { timeout: 20000 });
}

const dockLabels = (page: Page) => page.evaluate(() =>
  [...document.querySelectorAll('#hyt-dock .hyt-dock-tile')].map((a) => (a.getAttribute('aria-label') || '').trim()));

const openSheet = async (page: Page) => {
  await page.locator('#hyt-dock .hyt-dock-all').click({ force: true });
  await page.waitForTimeout(600);
};

const removedGroup = (page: Page) => page.evaluate(() => {
  const group = document.querySelector('.hyt-dock-sheet-group.is-removed');
  if (!group) return null;
  return {
    title: (group.querySelector('h3') || {}).textContent || '',
    rows: [...group.querySelectorAll('.hyt-dock-sheet-row')].map((r) => ({
      key: r.getAttribute('data-key'),
      label: (r.querySelector('.hyt-dock-sheet-label') || {}).textContent || '',
      hasRestore: !!r.querySelector('.hyt-dock-restore'),
    })),
  };
});

for (const w of [375, 390]) {
  test(`a destination can be removed and restored, at ${w}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: 844 }, hasTouch: true });
    const page = await ctx.newPage();
    await signInAsStudent(page);
    await page.goto(`${LITE}/pages/courses.html?api=${LITE}`);
    await page.waitForTimeout(6000);

    const before = await dockLabels(page);
    expect(before.length, 'the dock holds destinations').toBeGreaterThan(3);

    // remove the third destination, so "back in its own place" is a real assertion
    const target = before[2];
    await openSheet(page);
    const rowKey = await page.evaluate((label) => {
      const row = [...document.querySelectorAll('.hyt-dock-sheet-row')]
        .find((r) => ((r.querySelector('.hyt-dock-sheet-label') || {}).textContent || '').trim() === label);
      return row ? row.getAttribute('data-key') : null;
    }, target);
    expect(rowKey, 'the destination is in the sheet').toBeTruthy();

    const removeBtn = page.locator(`.hyt-dock-sheet-row[data-key="${rowKey}"] .hyt-dock-remove`);
    await expect(removeBtn, 'the row offers a remove control').toHaveCount(1);
    await removeBtn.click({ force: true });
    await page.waitForTimeout(800);

    const afterRemove = await dockLabels(page);
    expect(afterRemove.length, 'it left the dock').toBe(before.length - 1);
    expect(afterRemove.includes(target), 'and it is not on the dock any more').toBe(false);

    const group = await removedGroup(page);
    expect(group, 'the sheet carries a Removed group').not.toBeNull();
    expect(group!.title.trim(), 'named for what it holds').toBe('Removed');
    expect(group!.rows.some((r) => r.key === rowKey && r.hasRestore), 'with the destination and a way back').toBe(true);

    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('hyt_ui_prefs_v1') || '{}').dockRemoved || []);
    expect(stored, 'the removal is persisted beside the pins').toContain(rowKey);

    // a reload must not bring it back through the defaults
    await page.reload();
    await page.waitForTimeout(6000);
    const afterReload = await dockLabels(page);
    expect(afterReload.includes(target), 'the defaults do not reintroduce a removed destination').toBe(false);

    // restore, and it returns to its own place rather than to the end
    await openSheet(page);
    const restoreBtn = page.locator(`.hyt-dock-sheet-row[data-key="${rowKey}"] .hyt-dock-restore`);
    await expect(restoreBtn, 'and the Removed group offers the way back').toHaveCount(1);
    await restoreBtn.click({ force: true });
    await page.waitForTimeout(800);

    const afterRestore = await dockLabels(page);
    // eslint-disable-next-line no-console
    console.log('REMOVE ' + JSON.stringify({ w, before, afterRemove, afterRestore }));
    expect(afterRestore.length, 'it is back').toBe(before.length);
    expect(afterRestore[2], 'in the place it held, not at the end').toBe(target);
    const groupAfter = await removedGroup(page);
    expect(groupAfter, 'and the Removed group is gone when nothing is removed').toBeNull();

    await ctx.close();
  });
}

test('at desktop width the dock is not drawn, so there is no sheet to remove from', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/pages/courses.html');
  await page.waitForTimeout(4000);
  const state = await page.evaluate(() => {
    const nav = document.getElementById('hyt-dock');
    return { dockHeight: nav ? Math.round(nav.getBoundingClientRect().height) : 0, allControlVisible: !!nav && !!nav.querySelector('.hyt-dock-all') && nav.getBoundingClientRect().height > 0 };
  });
  expect(state.dockHeight, 'no dock at desktop width').toBe(0);
  expect(state.allControlVisible, 'and so no sheet control to press').toBe(false);
});
