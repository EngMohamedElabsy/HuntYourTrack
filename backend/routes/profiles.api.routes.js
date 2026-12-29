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
const { one, query, queryAll } = require('../db/mysql');
const { asyncHandler, ApiError } = require('../lib/http');
const { requireAuth } = require('../middleware/auth');
const { isoAt } = require('../lib/timestamps');
const SHARE = require('../../frontend/js/profile-share');
const PUBLIC_FIELDS = require('../lib/profile-public-fields');
const { normaliseForYou, forYouOut, FOR_YOU_COLUMNS } = require('../lib/for-you-profile');
const { normaliseRender, renderOut } = require('../lib/for-you-render');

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
  /* What a public link carries is decided here, not by whichever client built the payload. A field
     outside the list is refused rather than dropped: dropping it silently would tell the student
     their profile carries something it does not. */
  const outside = PUBLIC_FIELDS.outsideTheList(PUBLIC_FIELDS.rawProfile(text));
  if (outside.length) {
    throw new ApiError(400,
      `A published profile carries only the fields a reader is shown; remove: ${outside.slice(0, 5).join(', ')}.`,
      { code: 'PROFILE_FIELD_NOT_PUBLIC' });
  }
  return text;
}

/* Publishing again keeps the link. The account has one live link, and a republish updates what
   that link serves instead of minting a new one: rotating on every publish destroyed the id a
   company was already holding, so a student who fixed a typo on their profile killed every link
   they had sent, and the reader was told the student had switched the profile off. A new id is
   minted only when there is no live link, which is the deliberate act - switch the link off, then
   publish again. */
router.post('/profile/publish', requireAuth, asyncHandler(async (req, res) => {
  /* An administrator is never a student in the directory. Refusing at the door is what keeps the
     list free of admins without the list having to join accounts and read a role - the one place
     that would put a second source of truth about who is public into the product. */
  if (String(req.user.role || '').toLowerCase() === 'admin') {
    throw new ApiError(403, 'An administrator account cannot publish a profile.');
  }
  const payload = accepted(req.body && req.body.payload);
  if (!payload) {
    throw new ApiError(400, 'A published profile needs a name, and has to be one the page can read back.');
  }
  const userId = req.user.id;
  /* The link the account is already handing out, if there is one. Same id, new payload. */
  const live = await one(
    'SELECT id FROM profile_publications WHERE account_id = ? AND revoked_at IS NULL LIMIT 1',
    [userId]
  );
  const id = live ? live.id : newLinkId();
  await query(
    `INSERT INTO profile_publications (id, account_id, payload)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE id = VALUES(id), payload = VALUES(payload),
       published_at = CURRENT_TIMESTAMP, revoked_at = NULL`,
    [id, userId, payload]
  );
  const row = await one('SELECT id, published_at FROM profile_publications WHERE account_id = ? LIMIT 1', [userId]);
  res.status(201).json({ success: true, id: row.id, publishedAt: isoAt(row.published_at) });
}));

/* The owner's own link, so the page can show the one that is live instead of making a second. */
router.get('/profile/publish', requireAuth, asyncHandler(async (req, res) => {
  const row = await one(
    'SELECT id, published_at FROM profile_publications WHERE account_id = ? AND revoked_at IS NULL LIMIT 1',
    [req.user.id]
  );
  res.json({ success: true, id: row ? row.id : null, publishedAt: row ? isoAt(row.published_at) : null });
}));

router.delete('/profile/publish', requireAuth, asyncHandler(async (req, res) => {
  const result = await query(
    'UPDATE profile_publications SET revoked_at = CURRENT_TIMESTAMP WHERE account_id = ? AND revoked_at IS NULL',
    [req.user.id]
  );
  const off = result && typeof result.affectedRows === 'number' ? result.affectedRows : 0;
  res.json({ success: true, unpublished: off > 0 });
}));

/* No requireAuth: this is the link a company opens, and a company has no account. The id is
   checked against the alphabet the link is minted from before it reaches the database. */
router.get('/profiles/:id', asyncHandler(async (req, res) => {
  const id = String(req.params.id || '');
  const row = /^[A-Za-z0-9_-]{22}$/.test(id)
    ? await one('SELECT payload, published_at, account_id FROM profile_publications WHERE id = ? AND revoked_at IS NULL LIMIT 1', [id])
    : null;
  if (!row) throw new ApiError(404, NOTHING_OPENS);
  /* Same rule as the lite path: the rows come from the account, and only the four public fields
     leave the server. The file and the evidence URL stay behind.

     The column is `account_id`: `student_achievements` has never had a `user_id`, and this read
     asked for one anyway. The query therefore threw on every published profile, and the catch
     that followed turned the throw into an empty list, so every public link answered 200 with
     "no achievements" and nothing anywhere said why. A failed read is still not worth a 500 on
     the page a company opens, but it must not be indistinguishable from a student who has none. */
  let rows = [];
  try {
    rows = await queryAll(
      `SELECT title, issuer, finished, evidence_type FROM student_achievements
       WHERE account_id = ? AND profile_kind IS NULL ORDER BY created_at DESC LIMIT 40`,
      [row.account_id]
    );
  } catch (err) {
    console.error('[profiles] the achievements on publication %s could not be read: %s', id, err && err.message);
    rows = [];
  }
  const achievements = (rows || []).map((r) => ({
    title: r.title,
    issuer: r.issuer || '',
    finished: r.finished || '',
    proven: r.evidence_type === 'file' || r.evidence_type === 'link',
    evidence: r.evidence_type === 'file' ? 'certificate on file' : (r.evidence_type === 'link' ? 'issuer address checked' : 'your word only'),
  }));
  res.json({ success: true, payload: row.payload, publishedAt: isoAt(row.published_at), achievements });
}));

/* The directory: the profiles students chose to publish, and how many there are. The count is a
   COUNT(*) over the same table and the same condition the list reads, so the sentence above the
   list cannot disagree with the list. Fields come from the payload - the thing the student
   approved - never from the accounts table. */
function summary(id, payload, publishedAt) {
  const decoded = SHARE.decode(String(payload || ''));
  if (!decoded || !decoded.ok || !decoded.profile) return null;
  const profile = decoded.profile;
  const count = (key) => (Array.isArray(profile[key]) ? profile[key].length : 0);
  return {
    id,
    name: profile.name || '',
    department: profile.department || '',
    faculty: profile.faculty || '',
    country: profile.country || '',
    track: profile.track || '',
    steps: Number(profile.steps) || 0,
    done: Number(profile.done) || 0,
    achievements: count('achievements'),
    certificates: count('certificates'),
    courses: count('courses'),
    links: count('links'),
    photo: /^https:\/\//i.test(String(profile.photo || '')) ? profile.photo : (String(profile.photo || '').slice(0, 24) === 'data:image/' ? profile.photo : ''),
    publishedAt: isoAt(publishedAt)
  };
}

router.get('/profiles', asyncHandler(async (req, res) => {
  const rows = await queryAll(
    'SELECT id, payload, published_at FROM profile_publications WHERE revoked_at IS NULL ORDER BY published_at DESC LIMIT 200'
  );
  const profiles = rows.map((r) => summary(r.id, r.payload, r.published_at)).filter(Boolean);
  const total = await one('SELECT COUNT(*) AS n FROM profile_publications WHERE revoked_at IS NULL');
  res.json({ success: true, published: Number(total && total.n) || 0, count: profiles.length, profiles });
}));

/* ---------------------------------------------------------- the For you profile */

/* The profile the matcher reads, on the account instead of only in the browser.
 *
 * frontend/js/for-you.js has kept it under hyt.profile.<account id> in localStorage, so no
 * recommendation could be reproduced: the inputs that produced it were in one browser and nowhere
 * else, and the same student got different picks on a second device. These two verbs move the
 * record onto the account (062_for_you_profile.sql) and leave the browser copy as a cache.
 *
 * GET answers `profile: null` for an account that has never saved one - that is the signal the page
 * uses to keep reading its own copy, which is how an existing student loses nothing on the first
 * load after this ships. PUT is the whole profile, not a patch: the page has the whole object, and a
 * partial write would let two tabs disagree about which fields are current. */

router.get('/profile/for-you', requireAuth, asyncHandler(async (req, res) => {
  const row = await one(`SELECT ${FOR_YOU_COLUMNS} FROM student_profiles WHERE account_id = ? LIMIT 1`, [req.user.id]);
  res.json({ success: true, profile: forYouOut(row) });
}));

router.put('/profile/for-you', requireAuth, asyncHandler(async (req, res) => {
  const profile = normaliseForYou(req.body || {});
  const savedAt = new Date();
  const values = [profile.targetRole, JSON.stringify(profile.skills), profile.country, profile.city,
    profile.remoteOk ? 1 : 0, savedAt];
  const existing = await one('SELECT user_id FROM student_profiles WHERE account_id = ? LIMIT 1', [req.user.id]);
  if (existing) {
    await queryAll(
      `UPDATE student_profiles SET for_you_target_role = ?, for_you_skills_json = ?, for_you_country = ?,
         for_you_city = ?, for_you_remote_ok = ?, for_you_updated_at = ? WHERE account_id = ?`,
      [...values, req.user.id]
    );
  } else {
    /* The insert names the legacy uuid column, which is the table's primary key and has no default,
       and it carries the same shape the onboarding and enrolment routes write. */
    await queryAll(
      `INSERT INTO student_profiles (user_id, account_id, full_name, for_you_target_role, for_you_skills_json,
         for_you_country, for_you_city, for_you_remote_ok, for_you_updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [req.user.uuid, req.user.id, req.user.full_name, ...values]
    );
  }
  res.json({ success: true, profile: { v: 1, ...profile, updatedAt: savedAt.toISOString() } });
}));

/* ------------------------------------------------------ the profile a render was made under */

/* A rendered For you list, with the profile that produced it (071_for_you_renders.sql).
 *
 * The list is ranked in the browser, so the page is what knows what it drew: it posts the profile it
 * scored under and the ids in the order they were drawn, and this keeps them together. Replaying is
 * reading the row back - the profile is stored, not referenced, because the account's profile moves
 * on and a render that followed it would stop being a record of anything.
 *
 * The fingerprint is over the profile alone. Two renders under the same profile carry the same one
 * whatever the catalogue did in between, so "same profile in, same list out" is a property a test
 * can check, and a render made under a changed profile cannot share a fingerprint with one made
 * before the change - it is detectably different rather than silently re-ranked. */

router.post('/profile/for-you/render', requireAuth, asyncHandler(async (req, res) => {
  const render = normaliseRender(req.body || {});
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 32);
  await queryAll(
    `INSERT INTO for_you_renders (id, account_id, tab, profile_json, profile_fingerprint, items_json, item_count)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, req.user.id, render.tab, JSON.stringify(render.profile), render.fingerprint,
      JSON.stringify(render.items), render.items.length]
  );
  res.status(201).json({
    success: true,
    render: {
      id,
      tab: render.tab,
      fingerprint: render.fingerprint,
      itemCount: render.items.length,
      createdAt: new Date().toISOString(),
    },
  });
}));

/* Replay: the profile and the items exactly as they were drawn. */
router.get('/profile/for-you/render/:id', requireAuth, asyncHandler(async (req, res) => {
  const row = await one(
    `SELECT id, tab, profile_json, profile_fingerprint, items_json, created_at
       FROM for_you_renders WHERE id = ? AND account_id = ? LIMIT 1`,
    [String(req.params.id || ''), req.user.id]
  );
  if (!row) throw new ApiError(404, 'No rendered list with that id.');
  res.json({ success: true, render: renderOut(row) });
}));

/* The account's own renders, newest first: what a page lists to show a list was replayed before. */
router.get('/profile/for-you/renders', requireAuth, asyncHandler(async (req, res) => {
  const limit = Math.max(1, Math.min(20, Number(req.query.limit) || 5));
  const rows = await queryAll(
    `SELECT id, tab, profile_json, profile_fingerprint, items_json, created_at
       FROM for_you_renders WHERE account_id = ? ORDER BY created_at DESC, id DESC LIMIT ${limit}`,
    [req.user.id]
  );
  res.json({ success: true, renders: (rows || []).map(renderOut) });
}));

module.exports = router;
