'use strict';
/**
 * Employer postings and the admin decision over them. MySQL, full mode only.
 *
 *   POST   /opportunities        employer (or admin) writes a posting, status pending
 *   PATCH  /opportunities/:id    employer: change a posting they wrote, back to pending
 *   DELETE /opportunities/:id    employer: take their own posting down
 *   GET    /opportunities/mine   the employer's own postings, whatever their status
 *   GET    /approvals            admin: the queue, pending first, plus what was decided
 *   PATCH  /approvals/:id        admin: approved_permanent | approved_once | revoked
 *
 * The student list is not touched here: opportunities.api.routes.js appends the
 * approved postings to the same list the catalogue already serves, so the page
 * keeps one read path.
 */
const express = require('express');
const { query, queryAll, one } = require('../db/mysql');
const { asyncHandler, ApiError } = require('../lib/http');
const {requireAuth, requireRole, requireScope } = require('../middleware/auth');
const postings = require('../lib/postings');

const router = express.Router();

router.post('/opportunities', requireAuth, requireRole('employer', 'admin'), asyncHandler(async (req, res) => {
  let clean;
  try {
    clean = postings.normalize(req.body);
  } catch (err) {
    throw new ApiError(err.status || 400, err.message);
  }
  const postingId = postings.newId();
  await query(
    `INSERT INTO employer_postings
       (posting_id, employer_user_id, employer_name, title, org, kind, faculty, location, deadline, apply_url, description, seat, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
    [
      postingId,
      req.user.id,
      req.user.name || null,
      clean.title,
      clean.org || req.user.name || null,
      clean.kind,
      clean.faculty,
      clean.location,
      clean.deadline,
      clean.apply_url,
      clean.description,
      clean.seat,
    ]
  );
  const row = await one('SELECT * FROM employer_postings WHERE posting_id = ?', [postingId]);
  res.status(201).json({ success: true, posting: postings.toApi(row) });
}));

/* The employer's own posting: edit and delete.
 * POST creates a posting and the admin queue decides whether it goes live. These two let the
 * seat that wrote it fix a typo or take it down without asking an admin, and an edit returns
 * the posting to 'pending', because what the admin approved was the old text. */
async function ownPostingRow(req) {
  const row = await one('SELECT * FROM employer_postings WHERE posting_id = ?', [req.params.id]);
  if (!row) throw new ApiError(404, 'No posting with that id.');
  if (String(row.employer_user_id) !== String(req.user.id) && req.user.role !== 'admin') {
    throw new ApiError(403, 'That posting belongs to another employer.');
  }
  return row;
}

router.patch('/opportunities/:id', requireAuth, asyncHandler(async (req, res) => {
  const row = await ownPostingRow(req);
  let clean;
  try {
    clean = postings.normalize(req.body);
  } catch (err) {
    throw new ApiError(err.status || 400, err.message);
  }
  const backToReview = row.status !== 'pending';
  const values = [
    clean.title, clean.org, clean.kind, clean.faculty, clean.location,
    clean.deadline, clean.apply_url, clean.description, clean.seat,
  ];
  if (backToReview) {
    await query(
      `UPDATE employer_postings
          SET title = ?, org = ?, kind = ?, faculty = ?, location = ?, deadline = ?, apply_url = ?,
              description = ?, seat = ?, status = 'pending', decided_by = NULL, decided_at = NULL
        WHERE posting_id = ?`,
      values.concat([req.params.id])
    );
  } else {
    await query(
      `UPDATE employer_postings
          SET title = ?, org = ?, kind = ?, faculty = ?, location = ?, deadline = ?, apply_url = ?,
              description = ?, seat = ?
        WHERE posting_id = ?`,
      values.concat([req.params.id])
    );
  }
  const updated = await one('SELECT * FROM employer_postings WHERE posting_id = ?', [req.params.id]);
  res.json({ success: true, backToReview, posting: postings.toApi(updated) });
}));

router.delete('/opportunities/:id', requireAuth, asyncHandler(async (req, res) => {
  const row = await ownPostingRow(req);
  await query('DELETE FROM employer_postings WHERE posting_id = ?', [req.params.id]);
  res.json({ success: true, deleted: row.posting_id });
}));

router.get('/opportunities/mine', requireAuth, asyncHandler(async (req, res) => {
  const rows = await queryAll(
    'SELECT * FROM employer_postings WHERE employer_user_id = ? ORDER BY created_at DESC',
    [req.user.id]
  );
  res.json({ success: true, count: rows.length, postings: rows.map(postings.toApi) });
}));

router.get('/approvals', requireAuth, requireRole('admin'), requireScope('approve_posts'), asyncHandler(async (req, res) => {
  const rows = await queryAll('SELECT * FROM employer_postings ORDER BY created_at DESC');
  const api = rows.map(postings.toApi);
  const pending = api.filter((p) => p.approval.status === 'pending');
  const decided = api.filter((p) => p.approval.status !== 'pending');
  res.json({
    success: true,
    count: api.length,
    pending,
    decided,
    counts: {
      pending: pending.length,
      approved_permanent: api.filter((p) => p.approval.status === 'approved_permanent').length,
      approved_once: api.filter((p) => p.approval.status === 'approved_once').length,
      revoked: api.filter((p) => p.approval.status === 'revoked').length,
      total: api.length,
    },
  });
}));

/* The employer's own decisions. /approvals is the admin queue and stays admin-only; this reads only
   the rows whose employer_user_id is the caller, so the answer is the same decision the admin made,
   seen from the side that owns the posting. */
/* An employer's own postings and what an admin decided about them: an employer surface, so a
 * student is refused rather than handed an empty employer-shaped payload. */
router.get('/employer/approvals', requireAuth, requireRole('employer', 'admin'), asyncHandler(async (req, res) => {
  const rows = await queryAll(
    'SELECT * FROM employer_postings WHERE employer_user_id = ? ORDER BY created_at DESC',
    [req.user.id]
  );
  const api = rows.map(postings.toApi);
  /* The decision names the admin who made it, not just an id. */
  const deciderIds = [...new Set(api.map((p) => p.approval && p.approval.by).filter(Boolean).map(String))];
  const deciders = deciderIds.length
    ? await queryAll(`SELECT id, name, email FROM users WHERE id IN (${deciderIds.map(() => '?').join(',')})`, deciderIds)
    : [];
  const nameOf = new Map(deciders.map((u) => [String(u.id), u.name || u.email || null]));
  api.forEach((p) => { if (p.approval && p.approval.by) p.approval.byName = nameOf.get(String(p.approval.by)) || null; });
  const pending = api.filter((p) => p.approval.status === 'pending');
  const decided = api.filter((p) => p.approval.status !== 'pending');
  res.json({
    success: true,
    count: api.length,
    pending,
    decided,
    counts: {
      pending: pending.length,
      approved_permanent: api.filter((p) => p.approval.status === 'approved_permanent').length,
      approved_once: api.filter((p) => p.approval.status === 'approved_once').length,
      revoked: api.filter((p) => p.approval.status === 'revoked').length,
      total: api.length,
    },
  });
}));

/* The employer's applicants, the read the Hiring Hub needs. Same paths and the same body as
 * backend/lite/routes.js answers, so the page is wired to one shape in both data layers.
 *
 * In this layer it answers 501 instead of a zero, and that is deliberate. `applications` carries an
 * internship_id foreign key into internships, so an application can never point at a posting; the
 * only table where a posting id could sit is the legacy opportunity_applications, written by
 * POST /opportunities/apply, and nothing here reads it. A zero would claim nobody applied, and this
 * layer cannot know that. Wiring it means giving the applications model a posting target first.
 */
router.get('/employer/applicants', requireAuth, requireRole('employer', 'admin'), asyncHandler(async (req, res) => {
  throw new ApiError(501, 'Applicant tracking is not wired to the MySQL data layer yet: an application has no way to point at a posting here.');
}));

router.patch('/employer/applicants/:id', requireAuth, requireRole('employer', 'admin'), asyncHandler(async (req, res) => {
  throw new ApiError(501, 'Applicant decisions are not wired to the MySQL data layer yet: an application has no way to point at a posting here.');
}));

router.patch('/approvals/:id', requireAuth, requireRole('admin'), requireScope('approve_posts'), asyncHandler(async (req, res) => {
  const decision = String((req.body || {}).decision || '').trim();
  if (!postings.DECISIONS.includes(decision)) {
    throw new ApiError(400, `decision must be one of ${postings.DECISIONS.join(', ')}`);
  }
  const row = await one('SELECT * FROM employer_postings WHERE posting_id = ?', [req.params.id]);
  if (!row) throw new ApiError(404, 'No posting with that id.');
  await query(
    'UPDATE employer_postings SET status = ?, decided_by = ?, decided_at = NOW() WHERE posting_id = ?',
    [decision, req.user.id, req.params.id]
  );
  const updated = await one('SELECT * FROM employer_postings WHERE posting_id = ?', [req.params.id]);
  res.json({ success: true, posting: postings.toApi(updated) });
}));

module.exports = router;
