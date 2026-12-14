'use strict';
/**
 * Enrolling in a track.
 *
 *   POST /tracks/enroll  { track }  ->  { success, track, previousTrack, changed, savedAt }
 *
 * WHY THIS ROUTE EXISTS. The home page's track cards carried a plain link to pages/auth.html, and
 * frontend/js/auth-overlay.js turns every click on a link to that page into the sign-in card. So a
 * student who was signed in pressed "Enroll Track", was asked to sign in, on every card, and
 * nothing was recorded anywhere: no handler, no session read, no request. The API layer was fixed
 * first (#2362: take the token back from the session cookie, retry once after a 401) and could not
 * reach this, because the button never called the API at all. This is the endpoint it calls.
 *
 * WHAT AN ENROLMENT IS HERE. student_profiles.career_track is the column this product already
 * reads as "the track this student is on": /auth/me answers it as onboarding.careerTrack, the
 * dashboard prints it, and pages/roadmap.html opens that track by default. Enrolling is that
 * column, set to the track whose card was pressed - so the press has a record the student sees on
 * the next page they open, and enrolling in another track moves it rather than piling up a second
 * answer to a question that has one.
 *
 * It deliberately does NOT write a row into user_roadmaps. That table holds a plan, and the
 * roadmap page draws a track's shipped ladder when the account holds no row for that track; a row
 * with an empty payload would read as a plan that has nothing in it and replace the ladder with an
 * empty canvas. A student enrols here, then works on the plan on the roadmap page, which saves it.
 *
 * The account comes from the token, never from the body: one student cannot enrol another.
 */
const express = require('express');
const { one, queryAll } = require('../db/mysql');
const { asyncHandler, ApiError } = require('../lib/http');
const { requireAuth } = require('../middleware/auth');
const { refuseUnknown } = require('../lib/body-keys');
const { isoAt } = require('../lib/timestamps');
const mongo = require('../db/mongo');

const router = express.Router();

/* The same bound the roadmap route puts on a track key (backend/routes/roadmap.api.routes.js):
   a track is a key in this product's data, so it is a bounded name and not a free-text field. A
   vocabulary check is deliberately absent, and for a measured reason: the home page's Embedded
   Systems card is a real track with no catalogue row behind it (its courses are filed under other
   tracks), so "must exist in courses.track" would refuse one of the four cards this route serves. */
const MAX_TRACK = 120;
const TRACK_KEYS = ['track'];

function trackOf(value) {
  if (value !== undefined && value !== null && typeof value !== 'string') {
    throw new ApiError(400, 'track must be text.');
  }
  const track = String(value === undefined || value === null ? '' : value).trim();
  if (!track) throw new ApiError(400, 'track is required.');
  if (track.length > MAX_TRACK) throw new ApiError(400, `track must be ${MAX_TRACK} characters or fewer.`);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(track)) {
    throw new ApiError(400, 'track must be a short name of letters, digits, dots, dashes or underscores.');
  }
  return track;
}

/* The sentence a signed-in account of the wrong kind reads. It must not ask them to sign in: they
   are signed in, and that was the whole complaint this route answers. */
function notAStudent(role) {
  const kind = role
    ? `${/^[aeiou]/i.test(role) ? 'an' : 'a'} ${role} account`
    : 'an account that is not a student';
  return `Enrolling in a track belongs to a student account. This is ${kind}, so nothing was recorded.`;
}

router.post('/tracks/enroll', requireAuth, asyncHandler(async (req, res) => {
  const role = String(req.user.role || '').toLowerCase();
  if (role !== 'student') throw new ApiError(403, notAStudent(role));

  let body;
  try {
    body = refuseUnknown('An enrolment', req.body, TRACK_KEYS);
  } catch (err) {
    throw new ApiError(err.status || 400, err.message);
  }
  const track = trackOf(body.track);

  const profile = await one(
    'SELECT career_track FROM student_profiles WHERE account_id = ? LIMIT 1',
    [req.user.id]
  );
  const previousTrack = profile && profile.career_track ? String(profile.career_track) : '';
  /* An account that signed up and went straight to the cards has no student_profiles row yet: the
     wizard creates it. The insert names the legacy uuid column, which is the table's primary key
     and has no default, and it carries the same shape the onboarding route writes. */
  if (profile) {
    await queryAll("UPDATE student_profiles SET career_track = ?, career_track_source = 'enrol' WHERE account_id = ?", [track, req.user.id]);
  } else {
    await queryAll(
      `INSERT INTO student_profiles (user_id, account_id, full_name, career_track, career_track_source)
       VALUES (?, ?, ?, ?, 'enrol')`,
      [req.user.uuid, req.user.id, req.user.full_name, track]
    );
  }

  const row = await one(
    'SELECT updated_at FROM student_profiles WHERE account_id = ? LIMIT 1',
    [req.user.id]
  );
  await mongo.logEvent('track.enroll', { actorId: req.user.id, track, previousTrack });
  res.json({
    success: true,
    track,
    previousTrack,
    changed: previousTrack !== track,
    savedAt: row ? isoAt(row.updated_at) : null,
  });
}));

module.exports = router;
module.exports.trackOf = trackOf;
module.exports.notAStudent = notAStudent;
