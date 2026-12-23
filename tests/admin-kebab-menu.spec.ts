import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN } from './support/sign-in';

/* The admin users table's row menu is lifted into document.body while it is open, and placed fixed
 * from its trigger button's rect, because the table sits in a wrapper with overflow:auto that would
 * clip it. The table is redrawn whenever the account counts come back, and a redraw replaces the
 * rows: the menu then outlived the row it was opened from, still on the body, placed against a rect
 * that no longer existed. A person with the menu open when the table refreshed got a menu floating
 * where their row used to be, and the button inside it was in the document but not paint-able.
 *
 * Measured on this build with the fix reverted to ef5e0224: open a row's menu, call
 * renderAdminUsersTable(), and the body still carries one open .hyt-kebab-menu whose __trigger is
 * no longer in the document. With the fix: no menu is left open and the next press opens one that
 * is painted.
 *
 * This runs on the lite server with the seeded demo admin, so it needs no database and costs a few
 * seconds - which is why it belongs in the shard rather than leaving the only guard in the
 * database-backed employer-delete flow.
 */

test('an open kebab menu does not outlive the row a redraw replaced', async ({ page }) => {
  await signIn(page, 'youssef.kamal@example.com');
  await page.goto(`${LITE_ORIGIN}/pages/admin.html`);
  /* The users panel can sit behind its tab, and this is about the menu's lifecycle rather than the
     table's visibility, so it waits for the rows to exist and presses the row's own button. */
  await page.waitForFunction(
    () => document.querySelectorAll('#admin-users-tbody .hyt-kebab-btn').length > 0,
    null,
    { timeout: 30000 },
  );

  const opened = await page.evaluate(() => {
    const button = document.querySelector('#admin-users-tbody .hyt-kebab-btn') as HTMLElement;
    button.click();
    const menu = document.querySelector('.hyt-kebab-menu.open') as HTMLElement | null;
    return { open: !!menu, onBody: menu ? menu.parentElement === document.body : false };
  });
  expect(opened.open, 'the row menu opens').toBe(true);
  expect(opened.onBody, 'and it is the body that holds it while it is open').toBe(true);

  const afterRedraw = await page.evaluate(() => {
    (window as any).renderAdminUsersTable();
    const loose = [...document.querySelectorAll('body > .hyt-kebab-menu')];
    return {
      openCount: document.querySelectorAll('.hyt-kebab-menu.open').length,
      looseOnBody: loose.length,
      looseOpen: loose.filter(menu => menu.classList.contains('open')).length,
    };
  });
  expect(afterRedraw.looseOpen, 'a redraw leaves no open menu behind on the body').toBe(0);
  expect(afterRedraw.openCount, 'and no menu is left open anywhere').toBe(0);

  const again = await page.evaluate(() => {
    const button = document.querySelector('#admin-users-tbody .hyt-kebab-btn') as HTMLElement;
    button.click();
    const menu = document.querySelector('.hyt-kebab-menu.open') as HTMLElement | null;
    if (!menu) return { opened: false, painted: false };
    const box = menu.getBoundingClientRect();
    return { opened: true, painted: box.width > 0 && box.height > 0 };
  });
  expect(again.opened, 'the next press still opens a menu').toBe(true);
  expect(again.painted, 'and that menu is painted').toBe(true);
});
