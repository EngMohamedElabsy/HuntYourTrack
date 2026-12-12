'use strict';
/**
 * The short profile link: the row a company opens with no account, and the switch that closes it.
 *
 * The row is the snapshot the page already knows how to draw. `payload` is the string the page
 * would have put in a fragment link, built and bounded by the same codec
 * (frontend/js/profile-share.js), and it is checked here by decoding it: a payload this server
 * cannot read is a payload that would not render, so it is refused rather than stored. One shape,
 * one normaliser - a published profile cannot show more than the student approved, because it is
 * the same object they copied and sent.
 *
 * Reading needs no session: the whole point is that the person who receives the link has no
 * account. Nothing on the route joins the accounts table, so there is no column here that could
 * carry an email or a phone number even by mistake.
 */
const crypto = require('crypto');
const express = require('express');
const { one, query } = require('../db/mysql');
const { asyncHandler, ApiError } = require('../lib/http');
const { requireAuth } = require('../middleware/auth');
const SHARE = require('../../frontend/js/profile-share');

const router = express.Router();

/* One sentence for a link that was switched off and for a link that never existed. Telling them
   apart would let anyone test whether a given student ever published, which is exactly the fact
   the switch is meant to take back. */
const NOTHING_OPENS = 'This link does not open a profile.';

/* 22 characters of url-safe randomness: 128 bits, short enough to paste, and never derived from
   the account. */
function newLinkId() {
  return crypto.randomBytes(16).toString('base64url').slice(0, 22);
}

function accepted(payload) {
  const text = typeof payload === 'string' ? payload.trim() : '';
  if (!text || text.length > SHARE.MAX_PAYLOAD) return null;
  const decoded = SHARE.decode(text);
  if (!decoded || !decoded.ok || !decoded.profile || !decoded.profile.name) return null;
  return text;
}

/* Publishing again is rotating: the account keeps one live link and the old id stops resolving. */
router.post('/profile/publish', requireAuth, asyncHandler(async (req, res) => {
  const payload = accepted(req.body && req.body.payload);
  if (!payload) {
    throw new ApiError(400, 'A published profile needs a name, and has to be one the page can read back.');
  }
  const id = newLinkId();
  const userId = String(req.user.id);
  await query(
    `INSERT INTO profile_publications (id, user_id, payload)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE id = VALUES(id), payload = VALUES(payload),
       published_at = CURRENT_TIMESTAMP, revoked_at = NULL`,
    [id, userId, payload]
  );
  const row = await one('SELECT id, published_at FROM profile_publications WHERE user_id = ? LIMIT 1', [userId]);
  res.status(201).json({ success: true, id: row.id, publishedAt: row.published_at });
}));

/* The owner's own link, so the page can show the one that is live instead of making a second. */
router.get('/profile/publish', requireAuth, asyncHandler(async (req, res) => {
  const row = await one(
    'SELECT id, published_at FROM profile_publications WHERE user_id = ? AND revoked_at IS NULL LIMIT 1',
    [String(req.user.id)]
  );
  res.json({ success: true, id: row ? row.id : null, publishedAt: row ? row.published_at : null });
}));

router.delete('/profile/publish', requireAuth, asyncHandler(async (req, res) => {
  const result = await query(
    'UPDATE profile_publications SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND revoked_at IS NULL',
    [String(req.user.id)]
  );
  const off = result && typeof result.affectedRows === 'number' ? result.affectedRows : 0;
  res.json({ success: true, unpublished: off > 0 });
}));

/* No requireAuth: this is the link a company opens, and a company has no account. The id is
   checked against the alphabet the link is minted from before it reaches the database. */
router.get('/profiles/:id', asyncHandler(async (req, res) => {
  const id = String(req.params.id || '');
  const row = /^[A-Za-z0-9_-]{22}$/.test(id)
    ? await one('SELECT payload, published_at FROM profile_publications WHERE id = ? AND revoked_at IS NULL LIMIT 1', [id])
    : null;
  if (!row) throw new ApiError(404, NOTHING_OPENS);
  res.json({ success: true, payload: row.payload, publishedAt: row.published_at });
}));

module.exports = router;
