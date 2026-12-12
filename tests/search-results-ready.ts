import type { Page } from '@playwright/test';

/* Waiting for a search surface to have finished counting, instead of reading it once.
 *
 * The results page ships a placeholder, not an empty slot: #search-results-root contains
 * <p id="hyt-search-booting">Searching…</p> and each tab slot holds "…" until runUnifiedSearch has
 * written a real number. Both are non-empty text, so "the results root has content" is already true
 * before anything has been counted, and Number("…".replace(/\D/g, '')) is 0. A spec that reads the
 * tab count at that moment reports "the results page counts 0 courses for python, the dropdown
 * counted 207" - a number the page never counted.
 *
 * It bit twice in one night on heads that could not touch the results page. On a quiet machine the
 * catalogue read finished first and the read was correct; under the suite's own concurrency (278
 * tests against one static host, a 6.7 MB catalogue) it did not. So the wait is on the state the
 * page is actually in once it has rendered, not on a stopwatch and not on a retry of the read:
 *
 *   - the booting line is gone (runUnifiedSearch replaced the root);
 *   - no "still counting providers" line is up (the counts are provisional while it is);
 *   - the store says it holds the whole catalogue, not the five-row seed it keeps when the read
 *     fails (frontend/js/catalog-store.js, catalogueLoaded());
 *   - the provider index is in (a provider query re-runs once it lands);
 *   - the tab holds a number. A real zero still satisfies this: by then something was counted.
 *
 * A page that never reaches that state is a finding, not a pass: the wait throws with the state it
 * was still in and how long it waited, so the failure says which part never arrived.
 */

/* The same budget the results page already had for its first render. CI runs the whole suite at
   once against one static host; this is a ceiling on the page, not an expected duration. */
export const READY_TIMEOUT = 60000;

export async function searchPageState(page: Page) {
  return page.evaluate(() => {
    const cell = document.getElementById('tab-count-courses');
    const root = document.getElementById('search-results-root');
    const store = (window as any).HYT_CATALOG;
    const providers = (window as any).HYT_PROVIDER_SEARCH;
    return {
      tab: cell ? (cell.textContent || '').trim() : 'no #tab-count-courses',
      booting: !!document.getElementById('hyt-search-booting'),
      providersPending: !!document.getElementById('hyt-providers-pending'),
      catalogueLoaded: store && typeof store.catalogueLoaded === 'function'
        ? store.catalogueLoaded()
        : 'no HYT_CATALOG.catalogueLoaded',
      providersLoaded: providers && typeof providers.isLoaded === 'function'
        ? providers.isLoaded()
        : 'no HYT_PROVIDER_SEARCH.isLoaded',
      results: root ? (root.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80) : 'no #search-results-root',
    };
  });
}

async function waitFor(page: Page, what: string, fn: (...args: any[]) => boolean, arg?: unknown) {
  const started = Date.now();
  try {
    await page.waitForFunction(fn, arg, { timeout: READY_TIMEOUT });
  } catch (err) {
    const state = await searchPageState(page).catch(() => 'unreadable');
    throw new Error(`waited ${Date.now() - started}ms for ${what}, and the page was still at ${JSON.stringify(state)}`);
  }
}

/* The results page (pages/search.html?q=...), once its counts are its own. */
export async function waitForSearchResults(page: Page, query?: string) {
  await waitFor(page, query ? `the results page to count "${query}"` : 'the results page to count', () => {
    if (document.getElementById('hyt-search-booting')) return false;
    if (document.getElementById('hyt-providers-pending')) return false;
    const store = (window as any).HYT_CATALOG;
    if (!store || typeof store.catalogueLoaded !== 'function' || !store.catalogueLoaded()) return false;
    const providers = (window as any).HYT_PROVIDER_SEARCH;
    if (!providers || typeof providers.isLoaded !== 'function' || !providers.isLoaded()) return false;
    const cell = document.getElementById('tab-count-courses');
    return !!cell && /^[\d,]+$/.test((cell.textContent || '').trim());
  });
}

/* The header dropdown (any catalogue page), once it has answered this query from the whole
   catalogue. It reads the provider index on the first keystroke and re-renders when it lands, so a
   read between those two renders counts a catalogue the reader never sees. */
export async function waitForSearchDropdown(page: Page, query: string) {
  await waitFor(page, `the header dropdown to count "${query}" from the whole catalogue`, (q: string) => {
    const input = document.getElementById('hyt-topbar-search-input') as HTMLInputElement | null;
    const dropdown = document.getElementById('hyt-topbar-search-dropdown');
    if (!input || !dropdown || input.value !== q) return false;
    const store = (window as any).HYT_CATALOG;
    if (!store || typeof store.catalogueLoaded !== 'function' || !store.catalogueLoaded()) return false;
    const providers = (window as any).HYT_PROVIDER_SEARCH;
    if (!providers || typeof providers.isLoaded !== 'function' || !providers.isLoaded()) return false;
    const text = dropdown.textContent || '';
    return /Courses\s*\([\d,]+\)/i.test(text) || /no matches/i.test(text);
  }, query);
}
