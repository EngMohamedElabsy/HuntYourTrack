'use strict';
/**
 * Published profiles: the row a company can read with no account, and the list a directory reads.
 *
 * The row is the snapshot the share link carries, normalised by the same codec the page uses
 * (frontend/js/profile-share.js). One shape, one normaliser: a directory that could show more than
 * the student approved is the failure this file exists to make impossible.
 */
const express = require('express');
const { queryAll, one, query } = require('../db/mysql');
const { asyncHandler, ApiError } = require('../lib/http');
const { requireAuth } = require('../middleware/auth');
const SHARE = require('../../frontend/js/profile-share');

const router = express.Router();

function publishedSnapshot(body) {
  const asked = body && (body.profile || body.snapshot || body);
  const snapshot = SHARE.snapshot(asked || {});
  if (!snapshot.name) return null;
  if (JSON.stringify(snapshot).length > 20000) return null;
  return snapshot;
}

/* The summary a directory lists. It is read from the snapshot, never from the accounts table: a
   student who did not publish has no snapshot, so there is nothing to summarise and nothing to
   leak. */
function summarise(id, snapshot) {
  const count = (key) => (Array.isArray(snapshot[key]) ? snapshot[key].length : 0);
  return {
    id,
    name: snapshot.name || '',
    faculty: snapshot.faculty || '',
    department: snapshot.department || '',
    country: snapshot.country || '',
    track: snapshot.track || '',
    steps: Number(snapshot.steps) || 0,
    done: Number(snapshot.done) || 0,
    achievements: count('achievements'),
    certificates: count('certificates'),
    courses: count('courses'),
    photo: /^https:\/\//i.test(String(snapshot.photo || '')) ? snapshot.photo : '',
  };
}

router.post('/profile/publish', requireAuth, asyncHandler(async (req, res) => {
  const snapshot = publishedSnapshot(req.body);
  if (!snapshot) {
    throw new ApiError(400, 'A published profile needs a name, and has to fit in one row.');
  }
  snapshot.id = String(req.user.id);
  const json = JSON.stringify(snapshot);
  await query(
    `INSERT INTO profile_publications (user_id, snapshot_json)
     VALUES (?, ?)
     ON DUPLICATE KEY UPDATE snapshot_json = VALUES(snapshot_json), updated_at = CURRENT_TIMESTAMP`,
    [String(req.user.id), json]
  );
  const row = await one('SELECT published_at FROM profile_publications WHERE user_id = ?', [String(req.user.id)]);
  res.status(201).json({ success: true, id: String(req.user.id), publishedAt: row && row.published_at });
}));

router.delete('/profile/publish', requireAuth, asyncHandler(async (req, res) => {
  const result = await query('DELETE FROM profile_publications WHERE user_id = ?', [String(req.user.id)]);
  const removed = result && typeof result.affectedRows === 'number' ? result.affectedRows : 0;
  res.json({ success: true, unpublished: removed > 0 });
}));

/* No requireAuth: this is the link a company opens, and a company has no account. */
router.get('/profiles/:id', asyncHandler(async (req, res) => {
  const row = await one('SELECT snapshot_json, published_at FROM profile_publications WHERE user_id = ?', [String(req.params.id)]);
  if (!row) throw new ApiError(404, 'No published profile with that id.');
  const snapshot = typeof row.snapshot_json === 'string' ? JSON.parse(row.snapshot_json) : row.snapshot_json;
  res.json({ success: true, profile: snapshot, publishedAt: row.published_at });
}));

/* The directory's list. `published` is how many students have published at all, so a page can tell
   "nobody has published yet" from "nobody matches" - two different facts, two different sentences. */
router.get('/students', asyncHandler(async (req, res) => {
  const term = String(req.query.q || '').trim();
  const rows = await queryAll('SELECT user_id, snapshot_json FROM profile_publications ORDER BY published_at DESC');
  const all = rows.map((r) => summarise(r.user_id, typeof r.snapshot_json === 'string' ? JSON.parse(r.snapshot_json) : r.snapshot_json));
  const needle = term.toLowerCase();
  const people = (needle
    ? all.filter((p) => String(p.name).toLowerCase().indexOf(needle) !== -1
      || String(p.track).toLowerCase().indexOf(needle) !== -1
      || String(p.department).toLowerCase().indexOf(needle) !== -1)
    : all).slice(0, 50);
  res.json({ success: true, published: all.length, count: people.length, people });
}));

module.exports = router;
