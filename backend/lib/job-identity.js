'use strict';
/**
 * One posting, one id.
 *
 * The seed keyed jobs by their position in the dataset (job-0001, job-0002 and so on) while the
 * reconciler keyed them by apply_url. The same posting therefore arrived as job-0128 and again as
 * its url, and no url-keyed row could ever match a position-keyed one, so every reconcile added the
 * whole file a second time: 516 seeded rows plus 512 url-keyed rows made 1,028 rows for 512
 * postings. Both paths call this function now, so an id follows the posting rather than the order
 * it happened to sit in.
 *
 * scripts/ci/verify-data-counts.js asserts that this function yields one id per posting across
 * frontend/data/jobs-live.json, so a dataset that reintroduces a duplicate fails the build.
 */
function normaliseUrl(url) {
  return String(url || '').trim().split('#')[0];
}

function jobExternalId(job) {
  const url = normaliseUrl(job && job.apply_url);
  if (url) return url.slice(0, 140);
  const title = String((job && job.title) || '').trim().toLowerCase();
  const company = String((job && job.company) || '').trim().toLowerCase();
  return `${title}@${company}`.slice(0, 140);
}

module.exports = { jobExternalId, normaliseUrl };
