'use strict';
/**
 * One posting, one id: the server's side of the rule.
 *
 * The seed keyed jobs by their position in the dataset (job-0001, job-0002 and so on) while the
 * reconciler keyed them by apply_url. The same posting therefore arrived as job-0128 and again as
 * its url, and no url-keyed row could ever match a position-keyed one, so every reconcile added
 * the whole file a second time: 516 seeded rows plus 512 url-keyed rows made 1,028 rows for 512
 * postings. Both paths call this function now, so an id follows the posting rather than the order
 * it happened to sit in.
 *
 * The rule itself lives in `frontend/js/job-identity.js`, because the browser has to build the
 * same string to save a posting against the account: it built `job-<slug of the url>` instead,
 * so every `POST /saves` for a job was answered "Job not found" and the save never left the
 * browser. One file, two readers, no second format to drift. This module stays as the backend's
 * name for it, so `backend/seed/seed.js` and the reconciler did not have to move.
 *
 * scripts/ci/verify-data-counts.js asserts that this function yields one id per posting across
 * frontend/data/jobs-live.json, so a dataset that reintroduces a duplicate fails the build.
 */
module.exports = require('../../frontend/js/job-identity.js');
