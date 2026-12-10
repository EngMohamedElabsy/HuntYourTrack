'use strict';
/**
 * One vocabulary for "a student applied to something", shared by both data layers.
 *
 * GET /employer/applicants is answered by whichever layer is serving, and the Hiring Hub renders
 * its cards, its counts and its table from that one response. The status list, the decisions an
 * employer may set and the counts were written twice (backend/lite/routes.js first, the MySQL
 * router later), which is how two layers start disagreeing. This is the one copy.
 *
 * A row carries no match score: nothing computes one for an application. `score` is null on every
 * row, `scored` says how many rows actually have one, and the page prints "Not scored" instead of
 * inventing a number.
 */
const STATUSES = ['submitted', 'in_review', 'accepted', 'rejected', 'withdrawn'];

/* What an employer may set. 'withdrawn' belongs to the student who applied. */
const DECISIONS = ['submitted', 'in_review', 'accepted', 'rejected'];

function counts(rows) {
  const by = (status) => rows.filter((r) => r.status === status).length;
  const scored = rows.filter((r) => typeof r.score === 'number').length;
  return {
    total: rows.length,
    submitted: by('submitted'),
    in_review: by('in_review'),
    accepted: by('accepted'),
    rejected: by('rejected'),
    withdrawn: by('withdrawn'),
    scored,
    highMatch: rows.filter((r) => typeof r.score === 'number' && r.score >= 85).length,
  };
}

module.exports = { STATUSES, DECISIONS, counts };
