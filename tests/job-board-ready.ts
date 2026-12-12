import type { Page } from '@playwright/test';

/* Waiting for the jobs board to have applied its own filter, instead of reading it at a guessed
 * moment.
 *
 * Both specs that read a filtered card used to fill #hyt-job-q and then sleep - 1200ms in
 * card-block-join, 900ms in raw-values - and read whatever was on screen. A sleep is a guess at how
 * long the board takes to redraw, and a read that lands before the redraw describes a board the
 * reader has already left. (Measured on this tree the guess was generous rather than load bearing:
 * the filter re-renders synchronously inside the input event the fill dispatches, so the read after
 * it was already the filtered board. The guess is gone anyway - a wait on the board's own state
 * costs nothing and cannot be too short.)
 *
 * The condition is the board's own filter contract: there is at least one card, and every card on
 * screen carries the query - the same fields the filter matches on (role, company, skill), so an
 * unfiltered or half-redrawn board cannot satisfy it. A board that never filters is a finding, not
 * a pass: the wait throws with the cards it was still looking at and how long it waited.
 */
export const BOARD_TIMEOUT = 20000;

export async function waitForJobBoardFiltered(page: Page, query: string) {
  const started = Date.now();
  try {
    await page.waitForFunction((q: string) => {
      const cards = Array.from(document.querySelectorAll('.hyt-job-card')) as HTMLElement[];
      if (!cards.length) return false;
      const needle = q.toLowerCase();
      return cards.every((card) => (card.textContent || '').toLowerCase().indexOf(needle) !== -1);
    }, query, { timeout: BOARD_TIMEOUT });
  } catch (err) {
    const state = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('.hyt-job-card')) as HTMLElement[];
      const list = document.getElementById('hyt-job-list');
      return {
        cards: cards.length,
        firstCard: cards.length ? (cards[0].textContent || '').replace(/\s+/g, ' ').trim().slice(0, 70) : 'none',
        listText: list ? (list.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 90) : 'no #hyt-job-list',
      };
    }).catch(() => 'unreadable');
    throw new Error(`waited ${Date.now() - started}ms for the jobs board to filter to "${query}", and it was still at ${JSON.stringify(state)}`);
  }
}
