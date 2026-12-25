import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN } from './support/sign-in';

/* The admin users table's row menu is lifted into document.body while it is open, and placed fixed
 * from its trigger button's rect, because the table sits in a wrapper with overflow:auto that would
 * clip it. The table is redrawn whenever the account counts come back, and a redraw replaces the
 * rows, so an open menu loses the row it was opened from.
 *
 * WHY THE ASSERTION CHANGED. The first fix (ef5e0224) cleaned up after the repaint: a menu whose
 * trigger had left the document was closed, which stopped a stale menu floating where a row used to
 * be. It did not stop the repaint, so a person with the menu open still lost it - in the Docker
 * smoke that surfaced as "the row menu closed under the press", because the account read retries
 * while a cold server comes up and repaints the table on every non-answer. This build holds the
 * repaint instead: it runs when the menu closes. Both halves are asserted below, because a
 * deferral that kept a menu for a row that no longer exists would be worse than the bug it fixes -
 * a row still in the document means the menu stays and the repaint waits; a row gone means the
 * menu goes with it.
 *
 * Measured on this build with the fix reverted to ef5e0224: open a row's menu, call
 * renderAdminUsersTable(), and the body still carries one open .hyt-kebab-menu whose __trigger is
 * no longer in the document. With the fix: the menu is still open and its trigger is still in the
 * document, and the repaint it held lands when the menu closes.
 *
 * This runs on the lite server with the seeded demo admin, so it needs no database and costs a few
 * seconds - which is why it belongs in the shard rather than leaving the only guard in the
 * database-backed employer-delete flow.
 */

test('a redraw under an open menu waits for the menu, and the repaint lands when it closes', async ({ page }) => {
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

  /* The repaint is asked for with a filter that would visibly empty the table, so "it did not run"
     and "it ran" are different pages rather than a guess about timing. */
  const held = await page.evaluate(() => {
    const search = document.getElementById('admin-user-search') as HTMLInputElement;
    search.value = 'no-such-account-anywhere';
    const before = document.querySelectorAll('#admin-users-tbody tr').length;
    (window as any).renderAdminUsersTable();
    const menu = document.querySelector('body > .hyt-kebab-menu.open') as HTMLElement | null;
    return {
      before,
      after: document.querySelectorAll('#admin-users-tbody tr').length,
      stillOpen: !!menu,
      triggerInDocument: !!(menu && (menu as any).__trigger && document.contains((menu as any).__trigger)),
      openOnBody: document.querySelectorAll('body > .hyt-kebab-menu.open').length,
    };
  });
  expect(held.stillOpen, 'the menu a person has open is still open').toBe(true);
  expect(held.triggerInDocument, 'and the row it belongs to is still in the document').toBe(true);
  expect(held.openOnBody, 'and it is still the one menu on the body').toBe(1);
  expect(held.after, 'the repaint it held did not run under the menu').toBe(held.before);

  /* Closing the menu is the press that finishes the interaction, and the held repaint is owed. */
  await page.keyboard.press('Escape');
  await expect
    .poll(() => page.evaluate(() => ({
      rows: document.querySelectorAll('#admin-users-tbody tr').length,
      open: document.querySelectorAll('.hyt-kebab-menu.open').length,
    })), { timeout: 5000 })
    .toEqual({ rows: 1, open: 0 });
  const empty = await page.evaluate(() =>
    (document.querySelector('#admin-users-tbody') as HTMLElement).textContent || '');
  expect(empty, 'the held repaint landed as the filter it was asked for').toContain('No account matches this filter');
});

test('a redraw that takes the row away still leaves no menu on the body', async ({ page }) => {
  await signIn(page, 'youssef.kamal@example.com');
  await page.goto(`${LITE_ORIGIN}/pages/admin.html`);
  await page.waitForFunction(
    () => document.querySelectorAll('#admin-users-tbody .hyt-kebab-btn').length > 0,
    null,
    { timeout: 30000 },
  );

  const afterRedraw = await page.evaluate(() => {
    const button = document.querySelector('#admin-users-tbody .hyt-kebab-btn') as HTMLElement;
    button.click();
    const menu = document.querySelector('body > .hyt-kebab-menu.open') as HTMLElement;
    if (!menu) return { opened: false };
    /* the row a redraw replaced: the trigger leaves the document, the menu is left behind */
    (menu as any).__trigger.remove();
    (window as any).renderAdminUsersTable();
    const loose = [...document.querySelectorAll('body > .hyt-kebab-menu')];
    return {
      opened: true,
      openCount: document.querySelectorAll('.hyt-kebab-menu.open').length,
      looseOnBody: loose.length,
      looseOpen: loose.filter(m => m.classList.contains('open')).length,
    };
  });
  expect(afterRedraw.opened, 'the row menu opens').toBe(true);
  expect(afterRedraw.looseOpen, 'a redraw that took the row leaves no open menu behind on the body').toBe(0);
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
