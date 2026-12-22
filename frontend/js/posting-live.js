'use strict';
/**
 * Whether a posting is live: one test, one file, every reader.
 *
 * The harvest keeps a posting it looked for and did not find, marking it `stale: true`. The jobs API
 * filters those out (WHERE j.stale = 0), so any surface that counts or lists the file's rows without
 * this test can print a number the API can never return.
 *
 * Loaded as a plain script on the employer page (window.HYT_POSTING_LIVE) and required by the export
 * that writes counts.json (backend/lib/counts-from-files.js), so both read the same rule.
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
  return { isLive: isLive, livePostings: livePostings };
});
