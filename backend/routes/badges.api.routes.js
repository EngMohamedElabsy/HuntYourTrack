'use strict';
/**
 * Badges: what an account has earned, computed from the rows it actually has.
 *
 * The student surfaces draw a badge set. Until now there was no endpoint behind it, so a badge
 * could only be drawn by hand - a picture in the markup that says "Top learner" whatever the
 * account holds. That is the one thing this endpoint refuses to do: every badge below is a
 * threshold over rows the product already stores, and the answer carries the count it read and
 * the table it read it from, so a badge that is not earned can be checked rather than believed.
 *
 *   GET /badges
 *     { success, mode, accountId, earned, total, badges: [...], computedAt }
 *
 * One badge:
 *   { key, label, description, tier, target, unit, current, earned, earnedAt, evidence }
 *     current   how many of the thing the account has, right now, from one query
 *     target    how many are needed
 *     earned    current >= target
 *     earnedAt  the day the count reached the target (the target-th row's own date), or null
 *     evidence  { table, column, where } - what was read, so the number can be reproduced
 *
 * The set is deliberately small and each entry is a fact some other page already records. Nothing
 * here is stored: there is no badges table, no award row, and no way for an account to be given a
 * badge it did not earn. If a row is deleted, the badge goes with it on the next read.
 *
 * `earnedAt` reads the target-th row in date order rather than "the time this endpoint first saw
 * it", which is the difference between a date the data holds and a date this server invented.
 */
const express = require('express');
const { queryAll, one } = require('../db/mysql');
const { asyncHandler } = require('../lib/http');
const { requireAuth } = require('../middleware/auth');
const { roadmapProgress } = require('../lib/roadmap-progress');

const router = express.Router();

/* The target-th row's date, for a count that has reached its target.
 *
 * `where` is written by this module and never by a caller, so the table and column names in it are
 * code, not input. The OFFSET is a target from the catalogue below, which is also code: it is a
 * constant integer, which is why it is inlined - a placeholder in OFFSET is not portable and this
 * file is the only place the number comes from. */
async function countAndDate({ table, where, params, column, tiebreak, target }) {
  const row = await one(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`, params);
  const current = Number(row && row.n ? row.n : 0);
  if (current < target) return { current, at: null };
  const hit = await one(
    `SELECT ${column} AS at FROM ${table} WHERE ${where} ORDER BY ${column} ASC${tiebreak ? `, ${tiebreak} ASC` : ''} LIMIT 1 OFFSET ${target - 1}`,
    params
  );
  return { current, at: hit ? hit.at : null };
}

/* A date as the page prints it. The rows carry DATETIME, TIMESTAMP and DATE columns depending on
 * the table, and all three are read with dateStrings, so the first ten characters are the day. */
function dayOf(value) {
  if (!value) return null;
  const text = String(value);
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : null;
}

/* The badge set.
 *
 * `measure` is handed the account id and answers { current, at }. Everything a badge claims is in
 * these functions: the label says "saved a course, internship or job" because saved_items is what
 * is counted, and a badge whose rows do not exist yet reads 0 rather than being hidden, so the
 * page can draw the whole set with the unearned ones greyed.
 */
const BADGES = [
  {
    key: 'first-save',
    label: 'First save',
    description: 'Saved a course, internship or job.',
    tier: 'bronze',
    target: 1,
    unit: 'saved item',
    evidence: { table: 'saved_items', column: 'created_at', where: 'user_id = the account' },
    measure: (id) => countAndDate({
      table: 'saved_items', where: 'user_id = ?', params: [id], column: 'created_at', tiebreak: 'id', target: 1,
    }),
  },
  {
    key: 'first-application',
    label: 'First application',
    description: 'Applied to one opportunity.',
    tier: 'bronze',
    target: 1,
    unit: 'application',
    evidence: { table: 'applications', column: 'submitted_at', where: 'user_id = the account' },
    measure: (id) => countAndDate({
      table: 'applications', where: 'user_id = ?', params: [id], column: 'submitted_at', tiebreak: 'id', target: 1,
    }),
  },
  {
    key: 'five-applications',
    label: 'In the running',
    description: 'Applied to five opportunities.',
    tier: 'silver',
    target: 5,
    unit: 'applications',
    evidence: { table: 'applications', column: 'submitted_at', where: 'user_id = the account' },
    measure: (id) => countAndDate({
      table: 'applications', where: 'user_id = ?', params: [id], column: 'submitted_at', tiebreak: 'id', target: 5,
    }),
  },
  {
    key: 'plan-started',
    label: 'Plan started',
    description: 'Saved a roadmap for a track.',
    tier: 'bronze',
    target: 1,
    unit: 'roadmap',
    evidence: { table: 'user_roadmaps', column: 'created_at', where: 'user_id = the account' },
    measure: (id) => countAndDate({
      table: 'user_roadmaps', where: 'user_id = ?', params: [id], column: 'created_at', tiebreak: 'id', target: 1,
    }),
  },
  {
    /* A finished plan is a different fact from a saved one: the payload has to hold boxes and
       every one of them marked done. It is counted here, from the same rule the canvas uses
       (lib/roadmap-progress.js), rather than stored as a flag when the last box is ticked - a
       flag would survive the student reopening a box. */
    key: 'plan-completed',
    label: 'Plan finished',
    description: 'Finished every box on a saved roadmap.',
    tier: 'gold',
    target: 1,
    unit: 'finished roadmap',
    evidence: { table: 'user_roadmaps', column: 'updated_at', where: 'user_id = the account, payload done = payload boxes' },
    measure: async (id) => {
      const rows = await queryAll(
        'SELECT payload, updated_at FROM user_roadmaps WHERE user_id = ? ORDER BY updated_at ASC, id ASC',
        [id]
      );
      const finished = rows.filter((row) => {
        const payload = typeof row.payload === 'string' ? safeParse(row.payload) : row.payload;
        return roadmapProgress(payload).percent === 100;
      });
      return { current: finished.length, at: finished.length ? finished[0].updated_at : null };
    },
  },
  {
    key: 'course-verified',
    label: 'Course verified',
    description: 'Recorded a course completion that was verified.',
    tier: 'silver',
    target: 1,
    unit: 'verified course',
    /* completion_verifications is the table the verify path writes (POST /courses/:id/verify,
       backend/controllers/courses.controller.js). This badge counted course_completions first,
       which has no writer in this build: the badge could never be earned, and a badge nobody can
       earn is a stored claim that is always false. GET /completions reads the same rows, so the
       card, the list and the badge are one set. */
    evidence: { table: 'completion_verifications', column: 'created_at', where: "user_id = the account AND verified_status = 'verified'" },
    measure: (id) => countAndDate({
      table: 'completion_verifications', where: "user_id = ? AND verified_status = 'verified'", params: [id], column: 'created_at', target: 1,
    }),
  },
  {
    key: 'achievement-recorded',
    label: 'On the record',
    description: 'Added an achievement or a certificate.',
    tier: 'bronze',
    target: 1,
    unit: 'achievement',
    evidence: { table: 'student_achievements', column: 'created_at', where: 'account_id = the account' },
    measure: (id) => countAndDate({
      table: 'student_achievements', where: 'account_id = ?', params: [id], column: 'created_at', target: 1,
    }),
  },
  {
    /* Evidence is a link or a kept file: the same rule backend/lib/evidence.js answers as
       `evidence.present` on an achievement row, so the badge and the row cannot disagree about
       whether a record carries proof. `issuer_checked` in that block is the narrower question (is
       the link one of the issuers' own pages) and is not what this badge counts - it never was. */
    key: 'achievement-evidence',
    label: 'Proof kept',
    description: 'Three achievements with evidence attached.',
    tier: 'gold',
    target: 3,
    unit: 'achievements with evidence',
    evidence: {
      table: 'student_achievements',
      column: 'created_at',
      where: "account_id = the account AND evidence_type <> 'none' AND (evidence_url <> '' OR file_name IS NOT NULL)",
    },
    measure: (id) => countAndDate({
      table: 'student_achievements',
      where: "account_id = ? AND evidence_type <> 'none' AND (evidence_url <> '' OR file_name IS NOT NULL)",
      params: [id],
      column: 'created_at',
      target: 3,
    }),
  },
  {
    key: 'profile-published',
    label: 'Profile published',
    description: 'Published a profile link a company can open.',
    tier: 'silver',
    target: 1,
    unit: 'published profile',
    evidence: { table: 'profile_publications', column: 'published_at', where: 'account_id = the account AND revoked_at IS NULL' },
    measure: (id) => countAndDate({
      table: 'profile_publications', where: 'account_id = ? AND revoked_at IS NULL', params: [id], column: 'published_at', target: 1,
    }),
  },
  {
    key: 'follows-three',
    label: 'Following',
    description: 'Followed three providers, tracks or companies.',
    tier: 'bronze',
    target: 3,
    unit: 'follows',
    evidence: { table: 'follows', column: 'created_at', where: 'user_id = the account' },
    measure: (id) => countAndDate({
      table: 'follows', where: 'user_id = ?', params: [id], column: 'created_at', tiebreak: 'id', target: 3,
    }),
  },
];

function safeParse(text) {
  try {
    return JSON.parse(text);
  } catch (err) {
    return null;
  }
}

router.get('/badges', requireAuth, asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const accountId = req.user.id;
  /* One read per badge, in parallel: each is a COUNT over an index on the account id, and the
     answer is small. A single UNION would be fewer round trips and much harder to read, and this
     route is read once per page load, not per row. */
  const measured = await Promise.all(BADGES.map(async (badge) => {
    const result = await badge.measure(accountId);
    const current = Number(result.current || 0);
    return {
      key: badge.key,
      label: badge.label,
      description: badge.description,
      tier: badge.tier,
      target: badge.target,
      unit: badge.unit,
      current,
      earned: current >= badge.target,
      earnedAt: dayOf(result.at),
      evidence: badge.evidence,
    };
  }));
  const earned = measured.filter((b) => b.earned).length;
  res.json({
    success: true,
    mode: 'mysql',
    accountId,
    earned,
    total: measured.length,
    badges: measured,
    computedAt: new Date().toISOString(),
  });
}));

module.exports = router;
module.exports.BADGES = BADGES;
