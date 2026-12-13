import { expect, Page } from '@playwright/test';

/* Reading a figure that counts.
 *
 * js/count-up.js animates every figure on a page from zero to its value when the page opens, so
 * for a moment the number in the element is not the number the page means. A spec that asserts a
 * count has to wait for the figure to settle, the same way it waits for the catalogue to be read
 * before it counts cards.
 *
 * A figure carries data-count-settled once the number in it is final, and carries nothing while it
 * counts or while it still shows a placeholder ("…", "—"). Waiting for the attribute therefore
 * waits for a real number, not for the page's own "Searching…" state, which is the failure this
 * family of specs already had once.
 */
export async function waitForFigureSettled(page: Page, selector: string, timeout = 30000) {
  const figure = page.locator(selector).first();
  await expect(figure).toBeAttached({ timeout });
  await expect(figure).toHaveAttribute('data-count-settled', '', { timeout });
}

/* Every figure on the page has stopped counting. Nothing is awaited about a figure that never
 * gets a number, so this cannot hang on a placeholder: it only asks that no animation is running. */
export async function waitForCountsIdle(page: Page, timeout = 30000) {
  await page.waitForFunction(() => {
    const api = (window as any).HYT_COUNT;
    return !api || typeof api.pending !== 'function' || api.pending() === 0;
  }, null, { timeout });
}

/* A whole board of figures, settled. For a spec that reads a board as text rather than one element.
 *
 * This one waits on the board standing still rather than on every figure carrying the attribute,
 * because a board can hold a tile that never gets a number at all: the admin console's accounts
 * tile is a dash on a static host with no server behind it, and waiting for that tile to settle
 * would wait for ever. A board whose numbers are counting changes on every frame; two identical
 * readings with nothing counting in between is the board at rest. */
export async function waitForFiguresSettled(page: Page, root: string, timeout = 30000) {
  await page.waitForFunction((selector) => {
    const api = (window as any).HYT_COUNT;
    const board = document.querySelector(selector);
    if (!board) return false;
    if (api && typeof api.pending === 'function' && api.pending() > 0) return false;
    const key = '__hytSettledProbe:' + selector;
    const now = board.textContent;
    const before = (window as any)[key];
    (window as any)[key] = now;
    return before === now;
  }, root, { timeout, polling: 250 });
}
