'use strict';
/**
 * Whether a hand-added row is one the pages draw: one rule, one file, every reader.
 *
 * scripts/ci/manual-link-health.js records a verdict on every row of manual-postings.json, and 15 of
 * the 457 rows came back `dead` - the host answered with its own error page, or did not answer at
 * all. The row stays in the file, which is the administrator's ledger, and the pages stop drawing
 * it: the courses page offered 15 courses whose own record says the link does not answer.
 *
 * So there are two numbers over the same file, and they are not the same number. The ledger is every
 * row the administrator recorded; the drawn list is the rows whose link still answers. A page that
 * prints one under the other's name prints a total nobody can reconcile with the list beneath it.
 *
 * Loaded as a plain script on every page that loads js/manual-postings.js (window.HYT_MANUAL_ROW_VISIBLE)
 * and required by the producer that writes counts.json (backend/lib/counts-from-files.js), so the
 * drawn figure in counts.json and the drawn list on the page are the same rule rather than two.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.HYT_MANUAL_ROW_VISIBLE = api;
})(typeof window !== 'undefined' ? window : null, function () {
  function isDrawable(row) {
    const verdict = row && row.verification && row.verification.verdict;
    return String(verdict || '') !== 'dead';
  }

  function drawableRows(rows) {
    return (Array.isArray(rows) ? rows : []).filter(isDrawable);
  }

  return { isDrawable: isDrawable, drawableRows: drawableRows };
});
