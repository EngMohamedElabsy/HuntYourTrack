import { test, expect } from '@playwright/test';

/* A save with no session, on a page that promises one.
 *
 * The demo banner reads "Demo session - what you save stays in this browser", so a visitor who has
 * not signed in is invited to press Save. Both save controls used to answer that press with
 * nothing: the course bookmark opened the sign-in card and wrote no key at all, and the posting
 * bookmark did the same, so the button never even flipped. A control that does nothing under a
 * banner that promises the save is worse than no control, and it is the first thing anyone tries.
 *
 * Signed out, the save goes to this browser: the visitor's own mirror, keyed per visitor, which is
 * where every reader already looks when there is no account. These tests hold that, and hold that
 * nothing claims a session to do it.
 */

const COURSE = 'coursera-iGYdtQA7EfGQkhLpkq4N-Q';

test('signed out, Save on a course keeps it in this browser and the button says so', async ({ page }) => {
  await page.goto('/pages/details.html?type=course&id=' + encodeURIComponent(COURSE));

  const save = page.locator('#details-fav-btn');
  await expect(save).toHaveText(/Save to favorites/, { timeout: 25000 });
  await save.click();
  await expect(save).toHaveText(/Saved in favorites/, { timeout: 5000 });

  const stored = await page.evaluate(() => {
    const out: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) as string;
      if (/favorites|saved/.test(k)) out[k] = localStorage.getItem(k) as string;
    }
    return out;
  });
  const guest = stored['hyt_favorites_v1_guest'];
  expect(guest, 'the save has to land somewhere in this browser').toBeTruthy();
  expect(JSON.parse(guest).courses).toContain(COURSE);

  // the sign-in card is not the answer to a press that saved something
  const overlay = page.locator('#hyt-auth-overlay, .hyt-auth-overlay');
  if (await overlay.count()) await expect(overlay).toBeHidden();
});

test('signed out, Save on a posting keeps it in this browser and the button flips', async ({ page }) => {
  await page.goto('/pages/jobs.html');
  const save = page.locator('.hyt-job-save[data-job-id]').first();
  await expect(save).toHaveAttribute('aria-pressed', 'false', { timeout: 40000 });

  const id = await save.getAttribute('data-job-id');
  expect(id && id.length).toBeGreaterThan(0);
  await save.click();
  await expect(save).toHaveAttribute('aria-pressed', 'true', { timeout: 5000 });

  /* A signed-out save is the browser's own list: `_guest`, because the key names its owner now
     (js/api.js, HYT_USER_STATE.scopedKey). */
  const stored = await page.evaluate(() => localStorage.getItem('hyt_job_saved_v1_guest'));
  expect(stored, 'the posting save has to land in this browser').toBeTruthy();
  expect(JSON.parse(stored as string)).toContain(id);

  // and it is the id the account stores a posting under, not a display slug of our own
  expect(id).not.toMatch(/^job-/);
});
