'use strict';
/**
 * The completions a student recorded, and the evidence each one carries.
 *
 *   GET /completions          -> { success, mode, count, completions: [...] }
 *   GET /completions?all=1    -> the same, including the ones that were not verified
 *
 * Why this route exists: "Completed Certificates" on the student overview had no read behind it.
 * The card added one in the browser each time a verify call succeeded and forgot it on reload, so
 * the page told a student they held a certificate that no screen could show them, and after a
 * refresh it said they held none. A figure with no read is worse than a dash.
 *
 * `count` is the length of the list in the same answer - not a second query, and not a number the
 * page has to trust while it draws a different set. A page that lists these rows and prints this
 * count cannot disagree with itself.
 *
 * The rows are completion_verifications - the table the verify path actually writes
 * (backend/controllers/courses.controller.js, POST /courses/:id/verify) - filtered to
 * verified_status 'verified' by default: a pending or rejected submission is not a certificate and
 * must not be counted as one. ?all=1 is there for a page that wants to show a submission waiting,
 * and it says what it is.
 *
 * course_completions was the first table named here and it has no writer anywhere in this build:
 * every row it could ever hold would be one nothing wrote. The verify path writes
 * completion_verifications, so that is what this reads.
 *
 * `evidence` comes from backend/lib/evidence.js, the one place that decides whether a record holds
 * evidence and whether its link is an issuer's own page. The achievements payload answers the same
 * block for the same reason: two rules for one word read as two numbers on two screens.
 */
const express = require('express');
const { queryAll } = require('../db/mysql');
const { asyncHandler } = require('../lib/http');
const { requireAuth } = require('../middleware/auth');
const { isoAt } = require('../lib/timestamps');
const { evidenceOf } = require('../lib/evidence');

const router = express.Router();

function completionOut(row) {
  return {
    id: row.id,
    status: row.verified_status || 'pending',
    verification_type: row.verification_type || null,
    evidence_url: row.evidence_url || '',
    score: row.score === null || row.score === undefined ? null : Number(row.score),
    verified_at: isoAt(row.verified_at),
    created_at: isoAt(row.created_at),
    /* The course the row names, when the catalogue still holds it: the public id is what a card
       links with, and a course that has left the catalogue answers course: null rather than a row
       with no title - the completion is the student's record of something that happened. */
    course: row.course_id
      ? {
          id: String(row.course_id),
          title: row.course_title || null,
          provider: row.provider_name || null,
        }
      : null,
    evidence: evidenceOf({
      evidenceType: row.verification_type === 'manual' ? 'none' : 'link',
      evidenceUrl: row.evidence_url,
      fileName: null,
    }),
  };
}

router.get('/completions', requireAuth, asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const includeUnverified = req.query.all === '1' || req.query.all === 'true';
  /* course_id is the numeric courses.id; the catalogue's public id and title are joined in, and a
     completion whose course row has gone keeps its own row and answers course: null rather than
     disappearing - it is the student's record of something that happened. */
  const rows = await queryAll(
    `SELECT k.id, k.user_id, k.course_id, k.verification_type, k.evidence_url, k.score,
            k.verified_status, k.verified_at, k.created_at
       FROM completion_verifications k
      WHERE k.user_id = ?${includeUnverified ? '' : " AND k.verified_status = 'verified'"}
      ORDER BY COALESCE(k.verified_at, k.created_at) DESC, k.id DESC`,
    [req.user.id]
  );
  /* The course behind each row is named in a second read rather than a JOIN, because the two
     columns are compared in different collations on this schema (completion_verifications.course_id
     is utf8mb4_unicode_ci, courses.external_id is utf8mb4_0900_ai_ci) and MySQL refuses the join
     with ER_CANT_AGGREGATE_2COLLATIONS. Coercing one side would work until the next schema build
     changed a collation; matching in JavaScript has nothing to coerce. */
  const courseIds = [...new Set(rows.map((r) => String(r.course_id || '')).filter(Boolean))];
  const courses = courseIds.length
    ? await queryAll(
        `SELECT external_id, title, provider_id FROM courses WHERE external_id IN (${courseIds.map(() => '?').join(',')})`,
        courseIds
      )
    : [];
  const providerIds = [...new Set(courses.map((c) => c.provider_id).filter((v) => v !== null && v !== undefined))];
  const providers = providerIds.length
    ? await queryAll(`SELECT id, name FROM providers WHERE id IN (${providerIds.map(() => '?').join(',')})`, providerIds)
    : [];
  const courseById = new Map(courses.map((c) => [String(c.external_id), c]));
  const providerById = new Map(providers.map((p) => [String(p.id), p]));
  const completions = rows.map((row) => {
    const course = courseById.get(String(row.course_id || ''));
    const provider = course ? providerById.get(String(course.provider_id)) : null;
    return completionOut({
      ...row,
      course_title: course ? course.title : null,
      provider_name: provider ? provider.name : null,
    });
  });
  res.json({
    success: true,
    mode: 'mysql',
    scope: includeUnverified ? 'all' : 'verified',
    count: completions.length,
    completions,
  });
}));

module.exports = router;
