'use strict';
/**
 * One saved roadmap per account per track.
 *
 *   GET  /roadmap?track=<track>   -> { success, roadmap }   roadmap is null when nothing is stored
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

const router = express.Router();

const MAX_TRACK = 120;
const MAX_BYTES = 64 * 1024;

function trackOf(value) {
  const track = String(value === undefined || value === null ? '' : value).trim();
  if (!track) throw new ApiError(400, 'track is required.');
  if (track.length > MAX_TRACK) throw new ApiError(400, `track must be ${MAX_TRACK} characters or fewer.`);
  return track;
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
  });
}));

router.put('/roadmap', requireAuth, asyncHandler(async (req, res) => {
  if (!req.is('application/json')) throw new ApiError(415, 'Send the roadmap as application/json.');
  const body = req.body || {};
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
