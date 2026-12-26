'use strict';
/**
 * Whether a posting is live: one test, one file, every reader.
 *
 * The harvest keeps a posting it looked for and did not find, marking it `stale: true`. The jobs API
 * filters those out (WHERE j.stale = 0), so any surface that counts or lists the file's rows without
 * this test can print a number the API can never return.
 *
 * Loaded as a plain script on the employer page (window.HYT_POSTING_LIVE) and required by the export
 * that writes counts.json (backend/lib/counts-from-files.js) and by the provider-mix build
 * (scripts/build/provider-mix.js), so all three read the same rule.
 *
 * A posting also arrives repeated: the harvest writes the same address more than once, so "how many
 * postings are there" is the distinct addresses that are still live, not the file's row count. That
 * pair of steps is one function, listedPostings, because two files answering the same question
 * counted it two ways: on 26 December counts.json said 2,264 and provider-mix said 2,266, and the
 * difference was the two rows whose own page had answered 404 and been dropped by the live rule.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.HYT_POSTING_LIVE = api;
})(typeof window !== 'undefined' ? window : null, function () {
  function isLive(posting) {
    return !(posting && posting.stale === true);
  }
  function livePostings(rows) {
    return (Array.isArray(rows) ? rows : []).filter(isLive);
  }
  /** The postings a page lists: distinct addresses, live ones only. */
  function listedPostings(rows) {
    const distinct = new Map();
    for (const row of Array.isArray(rows) ? rows : []) {
      const address = String((row && (row.apply_url || row.applyUrl)) || '').trim();
      const key = address || String((row && row.title) || '').trim();
      if (key && !distinct.has(key)) distinct.set(key, row);
    }
    return livePostings([...distinct.values()]);
  }
  return { isLive: isLive, livePostings: livePostings, listedPostings: listedPostings };
});
