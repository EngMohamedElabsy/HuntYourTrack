import { test, expect, Page } from '@playwright/test';

import { signIn as signInShared } from './support/sign-in';
/* A pin may only add a destination the page does not already carry.

   Issue #1990: with Saved pinned, the student workspace offered two Save controls, one in the
   dock rail and one the pin drew in the top bar, both bookmark glyphs in the same bar. The pin
   list already refused to draw a destination the bar carried under a bar key; the rail names its
   destinations with data-section instead, so the same question asked only one way could not see
   it. These two assertions hold the rule: one visible Save control on a page with the rail, and
   still one on a page without it, where the pin is what puts it there. */

const LITE = 'http://127.0.0.1:4322';
const DEMO_PASSWORD = 'HuntYourTrack2026!';

/* The auth page navigates itself to the role's page once the token lands, so a goto issued right
 * after sign-in races that redirect: Chromium aborts the goto it was waiting on (net::ERR_ABORTED,
 * measured on 16 Dec under load, on both pages this spec visits). The page is doing what it should;
 * the test was asking for a navigation while another one was already in flight. So: wait for the
 * page to finish the navigation it started, and if the goto is aborted anyway, ask again once it
 * has settled. A bounded retry on one specific error, not a longer timeout. */
async function gotoPage(page: Page, url: string) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      return;
    } catch (error) {
      if (!/ERR_ABORTED/.test(String(error)) || attempt === 3) throw error;
      await page.waitForLoadState('domcontentloaded').catch(() => {});
    }
  }
}

async function signInAsStudent(page: Page, email = 'student@huntyourtrack.local') {
  await signInShared(page, email);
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

/* The page's own signals, instead of a clock.
 *
 * This spec used to wait 2s after the page loaded and 3s after the reload, then count. On a quiet
 * machine those three seconds covered the whole mount; on a loaded one they did not, and the count
 * landed in the middle of it - sometimes before the bar had drawn any mark at all (0 controls) and
 * sometimes after (1). Same sha, same product, different verdict, which is the shape of a flake.
 *
 * What the page actually signals: the guard clears hyt-auth-pending once it knows what it may
 * draw, the bar's marks land when shared-shell's mount() has run initBarPins() (the page's own
 * bookmark, or the one the pin draws), and the rail is built by the workspace dock before the pin
 * consults it. So wait for the mark to exist, then for two frames with the same count - the pin is
 * painted after the rail, and a count taken between the two is the race this spec is about, not
 * one it should report as a product fault. */
async function waitForSaveMarks(page: Page) {
  await page.waitForFunction(
    () => !document.documentElement.classList.contains('hyt-auth-pending'),
    null,
    { timeout: 20000 }
  );
  await page.waitForFunction(
    () =>
      !!document.querySelector(
        '#hyt-side-dock [data-section="saved"], #hyt-dock [data-section="saved"], [data-bar-key="saved"], #hyt-ws-bookmarks-btn'
      ),
    null,
    { timeout: 20000 }
  );
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const count = () =>
          document.querySelectorAll(
            '#hyt-side-dock [data-section="saved"], #hyt-dock [data-section="saved"], [data-bar-key="saved"], #hyt-ws-bookmarks-btn'
          ).length;
        let last = -1;
        let same = 0;
        const tick = () => {
          const now = count();
          same = now === last ? same + 1 : 0;
          last = now;
          if (same >= 2) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      })
  );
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
  /* domcontentloaded, not load: this page's guard can start a navigation of its own, and a goto
     waiting for 'load' is then aborted by the page it was waiting on (net::ERR_ABORTED, measured
     under load on 16 Dec). The wait below is what says the page has finished arriving. */
  await gotoPage(page, `${LITE}/pages/student.html?api=${LITE}`);
  await waitForSaveMarks(page);
  await pinSaved(page, ['saved', 'bell']);
  await page.reload();
  await waitForSaveMarks(page);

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
  await gotoPage(page, `${LITE}/pages/courses.html?api=${LITE}`);
  await waitForSaveMarks(page);
  await pinSaved(page, ['saved', 'bell']);
  await page.reload();
  await waitForSaveMarks(page);

  expect(await page.locator('#hyt-side-dock [data-section="saved"]').count(), 'this page has no rail').toBe(0);
  const controls = await visibleSaveControls(page);
  expect(controls.length, `one Save control on the page, found ${JSON.stringify(controls)}`).toBe(1);
});

test('the dashboard and profile bookmark open Saved, while the profile form says Save', async ({ page }) => {
  const email = `save-label-${Date.now()}-${test.info().project.name}@example.com`;
  const account = await page.request.post(`${LITE}/api/v1/auth/register`, { data: {
    email, name: 'Save Label Test', password: DEMO_PASSWORD, role: 'student',
  } });
  expect(account.ok()).toBe(true);
  await signInAsStudent(page, email);
  const student = `${LITE}/pages/student.html?api=${LITE}`;
  const saved = page.locator('[data-ws-section="saved"].active');
  await gotoPage(page, `${student}#overview`);
  const dashboard = page.locator('#sf-figures').getByRole('link', { name: 'Saved', exact: true });
  await expect(dashboard).toBeVisible();
  await dashboard.click();
  await expect(saved).toBeVisible();
  await expect(page).toHaveURL(/student\.html.*#saved$/);

  await gotoPage(page, `${LITE}/pages/profile.html?api=${LITE}`);
  await pinSaved(page, ['saved', 'bell']);
  await page.reload();
  const bookmark = page.locator('#hyt-shared-topbar [data-bar-key="saved"]');
  await expect(bookmark).toHaveAccessibleName(/^Saved(?: \(\d+\))?$/);
  await bookmark.click();
  await expect(saved).toBeVisible();
  await expect(page).toHaveURL(/student\.html.*#saved$/);

  await gotoPage(page, `${student}#settings`);
  /* The form is only drawn once the account has answered, so the page's own signal says when it is
     there: a form drawn empty while its values are still on the way is what a person reads as "my
     details are gone", and anything typed into it in that window is destroyed by the answer. */
  await expect(page.locator('#student-settings-card[data-state="ready"]')).toHaveCount(1, { timeout: 20000 });
  const submit = page.locator('#save-student-settings-btn');
  await expect(submit).toHaveText('Save');
  const bio = 'I am checking that a student profile edit persists.';
  await page.locator('#settings-bio').fill(bio);
  await submit.click();
  await expect(page.locator('#student-settings-status')).toContainText('Profile saved.');
  await page.reload();
  await expect(page.locator('#student-settings-card[data-state="ready"]')).toHaveCount(1, { timeout: 20000 });
  await expect(page.locator('#settings-bio')).toHaveValue(bio);
});
