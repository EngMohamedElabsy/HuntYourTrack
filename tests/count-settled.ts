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

/* Every figure inside one board, settled. For a spec that reads a board as text rather than one
 * element, this is the wait that keeps a mid-count number out of the assertion. It is scoped on
 * purpose: a figure elsewhere on the page that prints a sentence instead of a number ("None yet")
 * has nothing to settle, and waiting on it would wait for ever. */
export async function waitForFiguresSettled(page: Page, root: string, timeout = 30000) {
  await page.waitForFunction((selector) => {
    const api = (window as any).HYT_COUNT;
    if (!api) return true;
    const board = document.querySelector(selector);
    if (!board) return false;
    if (typeof api.pending === 'function' && api.pending() > 0) return false;
    const figures = board.querySelectorAll(api.selector);
    if (!figures.length) return false;
    for (let i = 0; i < figures.length; i++) {
      if (!figures[i].hasAttribute('data-count-settled')) return false;
    }
    return true;
  }, root, { timeout });
}
