/* HuntYourTrack · one posting, one id, on both sides of the wire.
 *
 * A saved posting is stored by the server against `jobs.external_id`, and the browser keeps the
 * same posting in `hyt_job_saved_v1`. Those were two different strings. The server keyed the row
 * by its apply url (`backend/lib/job-identity.js`), while the browser built `job-<slug of the url>`
 * for itself, so `POST /saves` was handed an id the table had never held, answered 404 "Job not
 * found", and the save lived only in the browser that made it. A posting saved on a laptop was not
 * saved on the account at all, and the roadmap's posting column was empty on every other device.
 *
 * So the rule lives here, once, and both sides read it: `backend/lib/job-identity.js` is now a
 * re-export of this file, and the pages load it before `catalog-store.js`. The rule itself is the
 * server's, unchanged, because the rows in `jobs` already carry it:
 *
 *   1. the apply url, fragment stripped, cut at 140 characters (the column's width);
 *   2. when a posting has no url, `title@company`, lower-cased, also cut at 140.
 *
 * `scripts/ci/verify-data-counts.js` asserts this yields one id per posting across the shipped
 * file, and `tests/job-identity.test.js` asserts the browser and the server still agree on every
 * row of it. Do not add a prefix, a slug or a hash here: the id is a stored value, not a display
 * format.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.HYT_JOB_IDENTITY = api;
}(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  var MAX = 140;

  /* The fragment never reaches the server and never identified a posting: two links to the same
     role that differ only after the `#` are the same role. */
  function normaliseUrl(url) {
    return String(url || '').trim().split('#')[0];
  }

  function jobExternalId(job) {
    var url = normaliseUrl(job && job.apply_url);
    if (url) return url.slice(0, MAX);
    var title = String((job && job.title) || '').trim().toLowerCase();
    var company = String((job && job.company) || '').trim().toLowerCase();
    return (title + '@' + company).slice(0, MAX);
  }

  return { jobExternalId: jobExternalId, normaliseUrl: normaliseUrl, MAX: MAX };
}));
