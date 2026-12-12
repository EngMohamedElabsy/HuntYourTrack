'use strict';
/**
 * One saved roadmap per account per track.
 *
 *   GET  /roadmap?track=<track>   -> { success, roadmap }   roadmap is null when nothing is stored
 *   GET  /roadmap                 -> the same for the track saved most recently, named in the body
 *   PUT  /roadmap  { track, roadmap }  -> { success }
 *
 * The roadmap page draws from the browser's own copy first and saves here as well,
 * so the plan follows the student to another device. Both calls are scoped to the
 * session user: the user id comes from the token, never from the body or the query.
 * The payload is capped so a runaway client cannot post a megabyte into the database.
 */
const express = require('express');
const { queryAll, one } = require('../db/mysql');
const { asyncHandler, ApiError } = require('../lib/http');
const { MAX_PLAN_DEPTH, depthOf, planTooDeep } = require('../lib/json-depth');
const { requireAuth } = require('../middleware/auth');
const { refuseUnknown } = require('../lib/body-keys');

const router = express.Router();

const MAX_TRACK = 120;
const MAX_BYTES = 64 * 1024;

function trackOf(value) {
  const track = String(value === undefined || value === null ? '' : value).trim();
  if (!track) throw new ApiError(400, 'track is required.');
  if (track.length > MAX_TRACK) throw new ApiError(400, `track must be ${MAX_TRACK} characters or fewer.`);
  return track;
}

/* The row's write time as a number of milliseconds, beside the DATETIME string.
 *
 * A client comparing "is my copy newer" needs a comparable value, and `updated_at` is not one:
 * "2026-12-12 18:08:38" read with Number() is NaN, which is 0, which makes every stored plan look
 * older than anything a browser holds. The student dashboard read that as "the browser wins" on
 * every load, so it drew its own default ladder instead of the account's plan - and, on a reload,
 * wrote the ladder over the plan. The epoch is answered here, where the row is, so no client has
 * to guess at a date format.
 */
function stampOf(value) {
  if (!value) return null;
  const ms = value instanceof Date ? value.getTime() : Date.parse(String(value).replace(' ', 'T'));
  return Number.isFinite(ms) ? ms : null;
}

// mysql2 hands a JSON column back already parsed; anything else is parsed here so a
// stored payload is never returned as a bare string.
function payloadOf(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch (err) {
    return null;
  }
}

router.get('/roadmap', requireAuth, asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  /* No ?track= means "whichever track I was last on". A browser that has never opened this account
     has no track to ask about, and the catalogue's first track is not the person's: without this the
     page opened an empty canvas on a track they had never chosen while their plan sat under another.
     Only an absent parameter means latest - ?track= is still the empty track, and still a 400. */
  if (req.query.track === undefined) {
    const latest = await one(
      'SELECT track, payload, updated_at FROM user_roadmaps WHERE user_id = ? ORDER BY updated_at DESC, id DESC LIMIT 1',
      [req.user.id]
    );
    /* empty is its own answer: a client that cannot tell "nothing saved" from "could not read"
       draws an empty canvas and means it */
    /* updated_at is a DATETIME with no fractional seconds, so two tracks saved in the same second
       tie on it; id is the row's write order and decides that case. It cannot decide a re-save of
       the SAME track - the row is updated in place, so id keeps its first write - and within one
       second only updated_at could, and cannot. Recorded here rather than fixed: a migration to
       DATETIME(3) is not worth it for this filter. */
    if (!latest) return res.json({ success: true, track: null, roadmap: null, updatedAt: null, updatedAtMs: null, empty: true });
    return res.json({
      success: true,
      track: latest.track,
      roadmap: payloadOf(latest.payload),
      updatedAt: latest.updated_at,
      updatedAtMs: stampOf(latest.updated_at),
      empty: false,
    });
  }
  const track = trackOf(req.query.track);
  const row = await one(
    'SELECT payload, updated_at FROM user_roadmaps WHERE user_id = ? AND track = ?',
    [req.user.id, track]
  );
  res.set('Cache-Control', 'no-store');
  res.json({
    success: true,
    track,
    roadmap: row ? payloadOf(row.payload) : null,
    updatedAt: row ? row.updated_at : null,
    updatedAtMs: row ? stampOf(row.updated_at) : null,
  });
}));

/* The keys this route reads. Everything else used to be dropped in silence: a caller that posted
   { track, plan } got "roadmap must be a JSON object" and no hint that `plan` was the problem, and a
   caller that posted { track, roadmap, steps } had `steps` thrown away without a word. */
const ROADMAP_KEYS = ['track', 'roadmap'];

router.put('/roadmap', requireAuth, asyncHandler(async (req, res) => {
  if (!req.is('application/json')) throw new ApiError(415, 'Send the roadmap as application/json.');
  let body;
  try {
    body = refuseUnknown('A roadmap', req.body, ROADMAP_KEYS);
  } catch (err) {
    throw new ApiError(err.status || 400, err.message);
  }
  const track = trackOf(body.track);
  const roadmap = body.roadmap;
  if (!roadmap || typeof roadmap !== 'object') throw new ApiError(400, 'roadmap must be a JSON object.');
  /* before the size check, which stringifies: stringifying a deeply nested payload is what used
     to throw the stack error and answer 500 where a 400 belongs */
  const depth = depthOf(roadmap);
  if (depth > MAX_PLAN_DEPTH) throw new ApiError(400, planTooDeep(depth));
  const serialised = JSON.stringify(roadmap);
  if (Buffer.byteLength(serialised, 'utf8') > MAX_BYTES) {
    throw new ApiError(413, `roadmap must be ${MAX_BYTES / 1024} KB or smaller.`);
  }
  await queryAll(
    `INSERT INTO user_roadmaps (user_id, track, payload) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE payload = VALUES(payload)`,
    [req.user.id, track, serialised]
  );
  const row = await one('SELECT updated_at FROM user_roadmaps WHERE user_id = ? AND track = ?', [req.user.id, track]);
  res.json({ success: true, track, updatedAt: row ? row.updated_at : null });
}));

module.exports = router;
module.exports.ROADMAP_KEYS = ROADMAP_KEYS;
