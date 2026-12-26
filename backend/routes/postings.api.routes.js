'use strict';
/**
 * Employer postings and the admin decision over them. MySQL, full mode only.
 *
 *   POST   /opportunities        employer (or admin) writes a posting, status pending
 *   PATCH  /opportunities/:id    employer: change a posting they wrote, back to pending
 *   POST   /opportunities/:id/stop     employer: take it off the board, reversible
 *   POST   /opportunities/:id/restore  employer: put a stopped posting back
 *   DELETE /opportunities/:id    employer: remove their own posting for good
 *   GET    /opportunities/mine   the employer's own postings, whatever their status
 *   GET    /employer/applicants  employer: who applied to this seat's postings, and the counts
 *   PATCH  /employer/applicants/:id  employer: submitted | in_review | accepted | rejected
 *   GET    /approvals            admin: the queue, pending first, plus what was decided
 *   PATCH  /approvals/:id        admin: approved_permanent | approved_once | revoked
 *
 * The student list is not touched here: opportunities.api.routes.js appends the
 * approved postings to the same list the catalogue already serves, so the page
 * keeps one read path.
 *
 * WHO the employer is, is the COMPANY and not the caller. A company can have more than one seat
 * (backend/lib/employer-membership.js, database/mysql/employer/056_employer_memberships.sql), so
 * every query below keys on the company the caller works for, and the row records which seat wrote
 * it in created_by_user_id. Keying on req.user.id is what made a second person on the same account
 * see an empty workspace.
 */
const express = require('express');
const { query, queryAll, one } = require('../db/mysql');
const { asyncHandler, ApiError } = require('../lib/http');
const {requireAuth, requireRole, requireScope } = require('../middleware/auth');
const postings = require('../lib/postings');
const media = require('../lib/media');
const { isoAt } = require('../lib/timestamps');
const applicantsLib = require('../lib/applicants');
const membership = require('../lib/employer-membership');
const mongo = require('../db/mongo');

const router = express.Router();

/* The company this request acts for.
 *
 * A seat resolves to the account it works for. An administrator holds no seat anywhere and keeps
 * the powers it had before this change (they act on the posting they named, under /approvals), so
 * an admin resolves to its own id and to every permission. Nothing here reads req.user.id as the
 * company for an employer: that is the bug this replaces. */
async function actingSeat(req) {
  const seat = await membership.membershipFor(req.user);
  if (seat) return seat;
  /* The fallback below belongs to an administrator and to nobody else.
   *
   * An admin holds no seat in anyone's company and keeps the powers it had before seats existed:
   * it acts on the posting it named, under /approvals. Every other account without an active seat
   * is refused here.
   *
   * This used to fall back for every account, and membershipFor() answers null for two different
   * people: an employer with no seat row at all - which is already answered as "its own company,
   * owner" inside membershipFor, so it never reaches this line - and an employer whose row says
   * 'removed'. The second one got the fallback, so a person the owner had removed could still
   * publish a posting under the company and read its applicant queue, while /employers/me and
   * /employers/team refused the same token. Measured on a seeded database: POST /opportunities
   * answered 201 and wrote the row with employer_user_id set to the removed person's own account,
   * and GET /employer/applicants answered 200 with an empty list.
   *
   * The product has one answer to "does this person work here", and it is this one. */
  if (req.user.role === 'admin') {
    return {
      companyId: req.user.id,
      role: req.user.role,
      permissions: membership.ROLE_NAMES.flatMap((name) => membership.permissionsOf(name)),
    };
  }
  throw new ApiError(403, 'This account does not work for a company.', { code: 'FORBIDDEN_ROLE' });
}

function requireSeatPermission(seat, permission) {
  if (seat.permissions.includes(permission)) return;
  const label = (membership.ROLES[seat.role] || {}).label || 'Seat';
  throw new ApiError(403, `A ${String(label).toLowerCase()} seat cannot do this: ${membership.PERMISSION_WORDS[permission] || permission}.`);
}

/* The picture the publish form collects.
 *
 * The form has always offered one - type, 2 MB limit, preview - and the payload never carried it, so
 * a picture was accepted and thrown away. A picked file arrives as a data URL: the bytes go into
 * account_media (the same store an account photo uses) and the row keeps the URL it is served from.
 * A typed https link is kept as it is. Anything else is refused here rather than stored as a URL a
 * browser will not load. */
async function storePostingImage(raw, accountId) {
  const value = String(raw || '').trim();
  if (!value) return null;
  if (/^data:/i.test(value)) {
    const parsed = media.parseDataUrl(value);
    if (!parsed) throw new ApiError(400, 'That image is not a PNG, JPEG or WebP under 2 MB.');
    const id = await media.storeMedia({ accountId, kind: 'posting', mime: parsed.mime, bytes: parsed.bytes });
    return media.mediaUrl(id);
  }
  if (/^https:\/\//i.test(value)) return value.slice(0, 1024);
  /* A picture this site already stores, handed back untouched by an edit: it is ours, it is where
     it belongs, and re-storing it would mean copying the same bytes on every save. Without this
     the edit form sent the posting's own /api/v1/media path and the save was refused, so a posting
     with a picture could not be edited at all. */
  if (postingImageId(value)) return value;
  throw new ApiError(400, 'A posting image has to be a file you pick or an https:// link.');
}

/* The stored id behind a posting's picture, when it is one of ours. */
function postingImageId(url) {
  const match = /^\/api\/v1\/media\/([A-Za-z0-9_-]{22})$/.exec(String(url || ''));
  return match ? match[1] : null;
}

router.post('/opportunities', requireAuth, requireRole('employer', 'admin'), asyncHandler(async (req, res) => {
  const seat = await actingSeat(req);
  requireSeatPermission(seat, 'postings.manage');
  let clean;
  try {
    clean = postings.normalize(req.body);
  } catch (err) {
    throw new ApiError(err.status || 400, err.message);
  }
  const imageUrl = await storePostingImage(clean.image_url, req.user.id);
  const postingId = postings.newId();
  /* Who posted it, kept apart from the organisation it is for. req.user carries the token's claims
     and not always a name, so employer_name came back NULL for every posting written through this
     route and the admin queue's "Posted by" line had nothing but the organisation to print. */
  const poster = req.user.name
    || (await one('SELECT full_name FROM app_users WHERE id = ?', [req.user.id]) || {}).full_name
    || null;
  await query(
    `INSERT INTO employer_postings
       (posting_id, employer_user_id, created_by_user_id, employer_name, title, org, kind, faculty, location, deadline, apply_url, description, image_url, seat, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
    [
      postingId,
      seat.companyId,
      req.user.id,
      poster,
      clean.title,
      clean.org,
      clean.kind,
      clean.faculty,
      clean.location,
      clean.deadline,
      clean.apply_url,
      clean.description,
      imageUrl,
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
async function ownPostingRow(req, seat) {
  const row = await one('SELECT * FROM employer_postings WHERE posting_id = ?', [req.params.id]);
  if (!row) throw new ApiError(404, 'No posting with that id.');
  if (String(row.employer_user_id) !== String(seat.companyId) && req.user.role !== 'admin') {
    throw new ApiError(403, 'That posting belongs to another company.', { code: 'FORBIDDEN_OTHER_ACCOUNT' });
  }
  return row;
}

router.patch('/opportunities/:id', requireAuth, asyncHandler(async (req, res) => {
  const seat = await actingSeat(req);
  requireSeatPermission(seat, 'postings.manage');
  const row = await ownPostingRow(req, seat);
  let clean;
  try {
    clean = postings.normalize(req.body);
  } catch (err) {
    throw new ApiError(err.status || 400, err.message);
  }
  const backToReview = row.status !== 'pending';
  const imageUrl = clean.image_url === undefined ? (row.image_url || null) : await storePostingImage(clean.image_url, req.user.id);
  /* a picture that was replaced is deleted, so the store does not fill with images nothing points
     at; the old one is only ours when it is one of our media URLs */
  if (row.image_url && imageUrl !== row.image_url) {
    const oldId = postingImageId(row.image_url);
    if (oldId) await media.deleteMedia(oldId).catch(() => {});
  }
  const values = [
    clean.title, clean.org, clean.kind, clean.faculty, clean.location,
    clean.deadline, clean.apply_url, clean.description, imageUrl, clean.seat,
  ];
  if (backToReview) {
    await query(
      `UPDATE employer_postings
          SET title = ?, org = ?, kind = ?, faculty = ?, location = ?, deadline = ?, apply_url = ?,
              description = ?, image_url = ?, seat = ?, status = 'pending', decided_by = NULL, decided_at = NULL,
              resubmitted_at = NOW()
        WHERE posting_id = ?`,
      values.concat([req.params.id])
    );
  } else {
    await query(
      `UPDATE employer_postings
          SET title = ?, org = ?, kind = ?, faculty = ?, location = ?, deadline = ?, apply_url = ?,
              description = ?, image_url = ?, seat = ?
        WHERE posting_id = ?`,
      values.concat([req.params.id])
    );
  }
  const updated = await one('SELECT * FROM employer_postings WHERE posting_id = ?', [req.params.id]);
  res.json({ success: true, backToReview, posting: postings.toApi(updated) });
}));

/* Stop and restore: the employer's own take-down that can be undone.
 *
 * Stopping sets stopped_at and leaves the row, the text and the admin's decision exactly as they
 * were, so the posting leaves the student board and comes back on restore with the approval it
 * already had. This is not DELETE: a stopped posting is still the employer's record, still in
 * their table, and still counted there. */
router.post('/opportunities/:id/stop', requireAuth, asyncHandler(async (req, res) => {
  /* THE SEAT, THEN THE ROW. This route called ownPostingRow(req) with one argument while the helper
     takes two, so seat was undefined and the helper's own ownership check threw
     "Cannot read properties of undefined (reading 'companyId')" - a 500 from a signed-in employer
     pressing Stop on their own posting, with the row untouched and the page saying the server hit an
     error it did not plan for. Nothing here could be reached: the crash was the first line that read
     the seat. The permission check the sibling routes make is made here too, so a seat without
     postings.manage cannot take a posting down by calling this instead of PATCH. */
  const seat = await actingSeat(req);
  requireSeatPermission(seat, 'postings.manage');
  const row = await ownPostingRow(req, seat);
  if (row.status === 'revoked') {
    throw new ApiError(409, 'An admin revoked this posting, so stopping it would change nothing. Ask an admin to restore it.');
  }
  /* A second press is refused by name rather than quietly stamping a new time: the page can say the
     posting is already down, which is the truth, instead of reporting a change that did not happen. */
  if (row.stopped_at) {
    throw new ApiError(409, 'This posting is already stopped. Nothing changed.');
  }
  await query('UPDATE employer_postings SET stopped_at = NOW() WHERE posting_id = ?', [req.params.id]);
  require('../lib/catalogue-files').invalidate('opportunities.json');
  const updated = await one('SELECT * FROM employer_postings WHERE posting_id = ?', [req.params.id]);
  res.json({ success: true, posting: postings.toApi(updated) });
}));

router.post('/opportunities/:id/restore', requireAuth, asyncHandler(async (req, res) => {
  // The same two arguments the stop route was missing: restore had the identical bug and would have
  // thrown the identical TypeError the moment anybody pressed it.
  const seat = await actingSeat(req);
  requireSeatPermission(seat, 'postings.manage');
  const row = await ownPostingRow(req, seat);
  if (!row.stopped_at) {
    throw new ApiError(409, 'This posting is not stopped, so there is nothing to restore.');
  }
  await query('UPDATE employer_postings SET stopped_at = NULL WHERE posting_id = ?', [req.params.id]);
  require('../lib/catalogue-files').invalidate('opportunities.json');
  const updated = await one('SELECT * FROM employer_postings WHERE posting_id = ?', [req.params.id]);
  res.json({ success: true, posting: postings.toApi(updated) });
}));

router.delete('/opportunities/:id', requireAuth, asyncHandler(async (req, res) => {
  const seat = await actingSeat(req);
  requireSeatPermission(seat, 'postings.manage');
  const row = await ownPostingRow(req, seat);
  await query('DELETE FROM employer_postings WHERE posting_id = ?', [req.params.id]);
  /* the picture goes with the posting: a removed posting does not leave its image in the store */
  const goneId = postingImageId(row.image_url);
  if (goneId) await media.deleteMedia(goneId).catch(() => {});
  require('../lib/catalogue-files').invalidate('opportunities.json');
  res.json({ success: true, deleted: row.posting_id });
}));

router.get('/opportunities/mine', requireAuth, asyncHandler(async (req, res) => {
  const seat = await actingSeat(req);
  const rows = await queryAll(
    'SELECT * FROM employer_postings WHERE employer_user_id = ? ORDER BY created_at DESC',
    [seat.companyId]
  );
  res.json({ success: true, count: rows.length, postings: rows.map(postings.toApi) });
}));

router.get('/approvals', requireAuth, requireRole('admin'), requireScope('approve_posts'), asyncHandler(async (req, res) => {
  const rows = await queryAll('SELECT * FROM employer_postings ORDER BY created_at DESC');
  const api = rows.map(postings.toApi);
  /* The decision record has to name the admin who decided, not the id they were stored under:
     "decided by 5" is the slot showing what sits behind it, on the one panel whose purpose is
     saying who decided. Same resolution as /employer/approvals below. */
  const deciderIds = [...new Set(api.map((p) => p.approval && p.approval.by).filter(Boolean).map(String))];
  const deciders = deciderIds.length
    ? await queryAll(`SELECT id, full_name, email FROM users WHERE id IN (${deciderIds.map(() => '?').join(',')})`, deciderIds)
    : [];
  const nameOfDecider = new Map(deciders.map((u) => [String(u.id), u.full_name || u.email || null]));
  api.forEach((p) => { if (p.approval && p.approval.by) p.approval.byName = nameOfDecider.get(String(p.approval.by)) || null; });
  const pending = api.filter((p) => postings.isQueueStatus(p.approval && p.approval.status));
  const decided = api.filter((p) => !postings.isQueueStatus(p.approval && p.approval.status));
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
  const seat = await actingSeat(req);
  requireSeatPermission(seat, 'company.read');
  const rows = await queryAll(
    'SELECT * FROM employer_postings WHERE employer_user_id = ? ORDER BY created_at DESC',
    [seat.companyId]
  );
  const api = rows.map(postings.toApi);
  /* The decision names the admin who made it, not just an id. */
  const deciderIds = [...new Set(api.map((p) => p.approval && p.approval.by).filter(Boolean).map(String))];
  const deciders = deciderIds.length
    /* `users` is the compatibility view over `accounts` (database/mysql/core/016_accounts.sql) and it
       has full_name, not name: the old column name made this read an error whenever a decision
       existed, which is every row on the page after the first approval. */
    ? await queryAll(`SELECT id, full_name, email FROM users WHERE id IN (${deciderIds.map(() => '?').join(',')})`, deciderIds)
    : [];
  const nameOf = new Map(deciders.map((u) => [String(u.id), u.full_name || u.email || null]));
  api.forEach((p) => { if (p.approval && p.approval.by) p.approval.byName = nameOf.get(String(p.approval.by)) || null; });
  const pending = api.filter((p) => postings.isQueueStatus(p.approval && p.approval.status));
  const decided = api.filter((p) => !postings.isQueueStatus(p.approval && p.approval.status));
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

/* The employer's applicants, the read the Hiring Hub needs. Same path and the same body as
 * backend/lite/routes.js answers, so the page is wired to one shape in both data layers.
 *
 * The rows come from `applications` and only from it: `applications.posting_id`
 * (database/mysql/student/027_application_posting_target.sql) is where a posting application lives, and
 * POST /applications is the only thing that writes one. The legacy opportunity_applications table is
 * not unioned in: nothing in this project reads it, the shipped pages never write it, and the legacy
 * endpoint that does now refuses a posting id (backend/controllers/opportunities.controller.js).
 * Migration 029 moved the posting rows that were already in it.
 *
 * A row carries no match score: nothing computes one for an application, so `score` is null and the
 * page prints "Not scored". counts.scored says how many rows actually have one, so a caller can tell
 * "none are high-match" from "nothing is scored".
 */
/* The account view has no deleted_at field. A tombstone write is currently the last account write,
 * so accounts.updated_at is the deletion instant; keep that assumption explicit until the schema
 * has a dedicated deletion timestamp. */
async function employerApplicantRows(companyId) {
  const rows = await queryAll(
    `SELECT a.id, a.status, a.submitted_at, a.cover_note, a.posting_id,
            u.full_name AS name, u.email, u.faculty AS track,
            u.status AS account_status, u.updated_at AS account_updated_at,
            p.title AS posting_title,
            d.full_name AS decided_by_name
       FROM applications a
       JOIN employer_postings p ON p.posting_id = a.posting_id
       JOIN app_users u ON u.id = a.user_id
       LEFT JOIN accounts d ON d.id = a.decided_by_user_id
      WHERE p.employer_user_id = ?
        AND a.status <> 'draft'
      ORDER BY a.submitted_at DESC, a.id DESC`,
    [companyId]
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name || 'Candidate',
    email: r.email || null,
    track: r.track || null,
    accountStatus: String(r.account_status || 'active'),
    accountDeletedAt: String(r.account_status || '') === 'deleted' ? isoAt(r.account_updated_at) : null,
    status: applicantsLib.STATUSES.includes(r.status) ? r.status : 'submitted',
    appliedAt: isoAt(r.submitted_at),
    postingId: r.posting_id,
    postingTitle: r.posting_title || null,
    coverNote: r.cover_note || null,
    /* Which seat recorded the decision, so a company with two people on it can tell who decided
       what. Null until somebody decides. */
    decidedBy: r.decided_by_name || null,
    score: null,
  }));
}

router.get('/employer/applicants', requireAuth, requireRole('employer', 'admin'), asyncHandler(async (req, res) => {
  const seat = await actingSeat(req);
  requireSeatPermission(seat, 'company.read');
  const rows = await employerApplicantRows(seat.companyId);
  res.json({ success: true, mode: 'mysql', count: rows.length, counts: applicantsLib.counts(rows), applicants: rows });
}));

router.patch('/employer/applicants/:id', requireAuth, requireRole('employer', 'admin'), asyncHandler(async (req, res) => {
  const seat = await actingSeat(req);
  requireSeatPermission(seat, 'applicants.decide');
  const status = String((req.body || {}).status || '').trim();
  if (!applicantsLib.DECISIONS.includes(status)) {
    throw new ApiError(400, `status must be one of ${applicantsLib.DECISIONS.join(', ')}`);
  }
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new ApiError(404, 'No application to one of your postings has that id.');
  /* The row has to be an application to a posting this seat owns. Anything else is a 404, never a
     write: the same ownership guard the lite layer applies before it touches the row. */
  const row = await one(
    `SELECT a.id, a.status, p.posting_id
       FROM applications a
       JOIN employer_postings p ON p.posting_id = a.posting_id
      WHERE a.id = ? AND p.employer_user_id = ? AND a.status <> 'draft'`,
    [id, seat.companyId]
  );
  if (!row) throw new ApiError(404, 'No application to one of your postings has that id.');
  /* A student who withdrew has taken the application back. The employer may still read the row -
     it is the record of something that happened - but a decision on it is not theirs to record, and
     answering 200 with a silent update would tell them a decision stood when the student had already
     gone. The page does not draw the controls for such a row; this is the rule behind that. */
  if (row.status === 'withdrawn') {
    throw new ApiError(409, 'The student withdrew this application, so there is no decision to record on it.');
  }
  /* The decision belongs to the seat that recorded it (applications.decided_by_user_id, added by
     056). A removal does not take the decision back: it stands, and it keeps naming who made it. */
  await query('UPDATE applications SET status = ?, decided_by_user_id = ? WHERE id = ?', [status, req.user.id, id]);
  await mongo.logEvent('application.decision', { actorId: req.user.id, applicationId: id, postingId: row.posting_id, status, companyId: seat.companyId });
  const updated = (await employerApplicantRows(seat.companyId)).find((a) => String(a.id) === String(id)) || null;
  res.json({ success: true, mode: 'mysql', applicant: updated });
}));

router.patch('/approvals/:id', requireAuth, requireRole('admin'), requireScope('approve_posts'), asyncHandler(async (req, res) => {
  const decision = String((req.body || {}).decision || '').trim();
  if (!postings.DECISIONS.includes(decision)) {
    throw new ApiError(400, `decision must be one of ${postings.DECISIONS.join(', ')}`);
  }
  const row = await one('SELECT * FROM employer_postings WHERE posting_id = ?', [req.params.id]);
  if (!row) throw new ApiError(404, 'No posting with that id.');
  await query(
    /* resubmitted_at is cleared here, so it only ever means "waiting again because the employer
       changed it": a decided posting is not waiting for anything. */
    'UPDATE employer_postings SET status = ?, decided_by = ?, decided_at = NOW(), resubmitted_at = NULL WHERE posting_id = ?',
    [decision, req.user.id, req.params.id]
  );
  /* the file the internships page paints from carries the approved postings: a decision here drops
     it, so the posting is on the site at the next load rather than at the next export */
  require('../lib/catalogue-files').invalidate('opportunities.json');
  const updated = await one('SELECT * FROM employer_postings WHERE posting_id = ?', [req.params.id]);
  const api = postings.toApi(updated);
  /* The page redraws this row from the response, so the name has to come back with it: a name
     added only on the next read leaves "decided by 5" on screen until a reload. */
  if (api.approval) api.approval.byName = req.user.full_name || req.user.name || req.user.email || null;
  res.json({ success: true, posting: api });
}));

module.exports = router;
