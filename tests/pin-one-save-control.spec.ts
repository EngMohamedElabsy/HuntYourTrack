import { test, expect, Page } from '@playwright/test';

/* A pin may only add a destination the page does not already carry.

   Issue #1990: with Saved pinned, the student workspace offered two Save controls, one in the
   dock rail and one the pin drew in the top bar, both bookmark glyphs in the same bar. The pin
   list already refused to draw a destination the bar carried under a bar key; the rail names its
   destinations with data-section instead, so the same question asked only one way could not see
   it. These two assertions hold the rule: one visible Save control on a page with the rail, and
   still one on a page without it, where the pin is what puts it there. */

const LITE = 'http://127.0.0.1:4322';
const DEMO_PASSWORD = 'HuntYourTrack2026!';

async function signInAsStudent(page: Page) {
  await page.goto(`${LITE}/pages/auth.html?api=${LITE}`);
  await page.fill('#login-email', 'student@huntyourtrack.local');
  await page.fill('#login-password', DEMO_PASSWORD);
  await page.click('#login-submit-btn');
  await page.waitForFunction(() => !!(sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token')), null, { timeout: 20000 });
}

/* The choice the pin records, written before the page loads, so the test measures the state the
   report is about rather than the default one. */
async function pinSaved(page: Page, keys: string[]) {
  await page.evaluate((list) => {
    const prefs = JSON.parse(localStorage.getItem('hyt_ui_prefs_v1') || '{}');
    prefs.pinnedBar = list;
    localStorage.setItem('hyt_ui_prefs_v1', JSON.stringify(prefs));
  }, keys);
}

const visibleSaveControls = (page: Page) => page.evaluate(() => {
  const visible = (el: Element) => !!(el as HTMLElement).offsetParent || el.getClientRects().length > 0;
  /* Every mark a page can reach its Saved list through: the rail's own section at desk width,
     the phone dock's own tile at phone width, the bar's bookmark (drawn by the page or by the
     pin), and the pin's own id. The phone dock was missing from this list when the mobile
     project first ran it, so a page that carried exactly one reachable Save control at 375 read
     as carrying none. */
  const marks = Array.from(document.querySelectorAll(
    '#hyt-side-dock [data-section="saved"], #hyt-dock [data-section="saved"], [data-bar-key="saved"], #hyt-ws-bookmarks-btn'
  )).filter(visible);
  return marks.map((el) => (el.id || el.tagName.toLowerCase()) + '@' + ((el.parentElement && (el.parentElement.id || el.parentElement.className)) || ''));
});

test('a pinned Saved adds no second Save control to a page that already carries one', async ({ page }) => {
  await signInAsStudent(page);
  await page.goto(`${LITE}/pages/student.html?api=${LITE}`);
  await page.waitForTimeout(2000);
  await pinSaved(page, ['saved', 'bell']);
  await page.reload();
  await page.waitForTimeout(3000);

  const rail = await page.locator('#hyt-side-dock [data-section="saved"]').count();
  /* The rail is drawn by width and by which destinations the account has, so its absence here
     means this page cannot show the duplicate this test is about, not that the pin failed.
     Skip rather than assert a layout the page is allowed not to have. */
  test.skip(rail === 0, 'this page draws no rail at this width, so a duplicate control cannot appear');

  const controls = await visibleSaveControls(page);
  expect(controls.length, `one Save control on the page, found ${JSON.stringify(controls)}`).toBe(1);
});

test('a page with no rail still offers exactly one Save control', async ({ page }) => {
  /* This case used to be skipped at phone width: the layout hid the page's own bookmark, and the
     catalogue boards have no rail and no Saved tile in the phone dock, so a signed-in student had
     no way to the saved list at all (#2117). The bookmark is no longer hidden there, so the phone
     projects hold the same rule as the desktop ones: exactly one reachable Save control. */
  await signInAsStudent(page);
  await page.goto(`${LITE}/pages/courses.html?api=${LITE}`);
  await page.waitForTimeout(2000);
  await pinSaved(page, ['saved', 'bell']);
  await page.reload();
  await page.waitForTimeout(3000);

  expect(await page.locator('#hyt-side-dock [data-section="saved"]').count(), 'this page has no rail').toBe(0);
  const controls = await visibleSaveControls(page);
  expect(controls.length, `one Save control on the page, found ${JSON.stringify(controls)}`).toBe(1);
});
