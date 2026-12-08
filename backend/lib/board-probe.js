'use strict';
/**
 * What a board's answer means, in one vocabulary, so the ingest and the connector check cannot
 * disagree about it.
 *
 * A status alone is not enough. Measured on a running stack 2026-12-08: SmartRecruiters answers
 * 200 with an empty list for a display name ("AECOM") and 200 with 100 postings for the real slug
 * ("aecom2"), so a status-only check certifies a board that reads nothing. The same 200-and-empty
 * from "dopay" is a board with no open postings, which is a true answer and not a fault.
 *
 * The two are told apart by the ref, not by the count. "AECOM" is not a board the ingest reads;
 * "aecom2" is. A feed that answers 200 with an empty list at a ref nobody knows is a ref to check.
 * The same answer at a ref the ingest reads is a board with nothing open, and dopay is exactly that:
 * it holds no postings now and it is not broken. What the board offered on an earlier run stays in
 * the reason - a board that drops from 12 postings to none deserves a look - but it does not change
 * the state, because a board that closes its last opening is not a wrong ref.
 *
 * States:
 *   ok          the feed answered and named at least one posting
 *   empty       200 and an empty list at a ref the ingest reads: a board with nothing open
 *   suspect-ref 200 and an empty list at a ref that is not a board the ingest reads
 *   gone        404 or 410: the address does not exist
 *   error       anything else, including a body that could not be counted
 *
 * refKnown defaults to false: a caller that has not established the ref gets the cautious answer,
 * because certifying a board that reads nothing is the failure this module exists to prevent.
 */
function statusFromError(error) {
  if (!error) return 200;
  const match = /HTTP (\d{3})/.exec(String(error));
  return match ? Number(match[1]) : null;
}

/** how many postings a feed's own payload names, per board family; null when it cannot be counted */
function postingsIn(source, payload) {
  if (!payload) return null;
  switch (source) {
    case 'lever':
      return Array.isArray(payload) ? payload.length : null;
    case 'greenhouse':
    case 'ashby':
    case 'workable':
      return Array.isArray(payload.jobs) ? payload.jobs.length : null;
    case 'smartrecruiters':
      // the API caps content at the page size it was asked for; totalFound is the real count
      if (typeof payload.totalFound === 'number') return payload.totalFound;
      return Array.isArray(payload.content) ? payload.content.length : null;
    case 'recruitee':
      return Array.isArray(payload.offers) ? payload.offers.length : null;
    case 'amazon':
      return Array.isArray(payload.hits) ? payload.hits.length : (typeof payload.totalResults === 'number' ? payload.totalResults : null);
    default:
      return null;
  }
}

function classifyBoard({ status, postings, previousPostings, refKnown = false } = {}) {
  if (status === 404 || status === 410) {
    return { state: 'gone', reason: `the address answered ${status}` };
  }
  if (typeof postings !== 'number' || Number.isNaN(postings)) {
    return { state: 'error', reason: status === 200 ? 'the feed answered but no postings could be counted' : 'the feed did not answer with postings' };
  }
  if (status !== 200) {
    return { state: 'error', reason: `the feed answered ${status === null ? 'with no usable status' : status}` };
  }
  if (postings > 0) return { state: 'ok', reason: '' };
  const before = Number(previousPostings || 0);
  if (!refKnown) {
    return {
      state: 'suspect-ref',
      reason: `200 with an empty list at a ref that is not a board the ingest reads${before > 0 ? `, after offering ${before} posting(s) on an earlier run` : ''}: check the board ref before believing the board is empty`,
    };
  }
  return {
    state: 'empty',
    reason: before > 0
      ? `200 with an empty list: the board is real and has nothing open, after offering ${before} posting(s) on an earlier run`
      : '200 with an empty list, and this board has never offered postings',
  };
}

module.exports = { classifyBoard, postingsIn, statusFromError };
