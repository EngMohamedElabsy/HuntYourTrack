'use strict';
/**
 * Enrolling in a track, against real MySQL.
 *
 *   POST /api/v1/tracks/enroll  { track }  ->  { success, track, previousTrack, changed, savedAt }
 *
 * The bug this holds shut lived in the browser: the home page's track cards were a plain link to
 * pages/auth.html, frontend/js/auth-overlay.js turns every click on such a link into the sign-in
 * card, and no request was ever sent - so a signed-in student pressed "Enroll Track" and was asked
 * to sign in. tests/track-enroll-signed-in-test.js drives that click in a browser; this file is the
 * server's half: the route the press now calls, and the record the student's next page reads.
 *
 * Runs behind tests/run-api-if-databases.js, which skips it when MySQL is not up.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const mongo = require('../../backend/db/mongo');
const { pool, queryAll } = require('../../backend/db/mysql');
const { createApp } = require('../../backend/app');

let server;
let base;
const createdUsers = [];

async function api(pathname, options = {}) {
  const res = await fetch(base + pathname, options);
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch (err) { body = text; }
  return { status: res.status, body };
}

function authHeaders(user) {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${user.token}` };
}

async function register(role) {
  const email = `track-enroll-${crypto.randomBytes(4).toString('hex')}@huntyourtrack.test`;
  const res = await api('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Track Enroller', email, password: 'TestPass123!', role }),
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const row = await queryAll('SELECT id FROM app_users WHERE email = ?', [email]);
  assert.equal(row.length, 1, 'the account is a row in app_users');
  createdUsers.push({ id: row[0].id });
  return { token: res.body.token, id: row[0].id };
}

test.before(async () => {
  await mongo.connect();
  const app = createApp();
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

test.after(async () => {
  for (const { id } of createdUsers) {
    /* the profile row is created by this route for an account that never ran the wizard, so it is
       cleared here; app_users cascades to whatever is left */
    await queryAll('DELETE FROM student_profiles WHERE account_id = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM user_roadmaps WHERE user_id = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM app_sessions WHERE user_id = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM app_users WHERE id = ?', [id]).catch(() => {});
  }
  await new Promise((resolve) => server.close(resolve));
  await mongo.close();
  await pool.end();
});

test('a signed-in student enrols, and the next page reads the track back', async () => {
  const student = await register();

  const first = await api('/tracks/enroll', {
    method: 'POST', headers: authHeaders(student), body: JSON.stringify({ track: 'fintech' }),
  });
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.success, true);
  assert.equal(first.body.track, 'fintech');
  assert.equal(first.body.changed, true);

  /* The record the student sees: /auth/me answers the track, which is what the dashboard prints
     and what pages/roadmap.html opens by default. */
  const me = await api('/auth/me', { headers: authHeaders(student) });
  assert.equal(me.status, 200, JSON.stringify(me.body));
  assert.ok(me.body.user.onboarding, 'the account carries the onboarding block after enrolling');
  assert.equal(me.body.user.onboarding.careerTrack, 'fintech');

  /* and it is the student_profiles row, not a value the route echoes back */
  const row = await queryAll('SELECT career_track FROM student_profiles WHERE account_id = ?', [student.id]);
  assert.equal(row.length, 1, 'the route created the profile row the wizard would have made');
  assert.equal(row[0].career_track, 'fintech');

  /* enrolling writes no plan: the roadmap page draws the track's own ladder for a track the
     account holds nothing for, and a row with an empty payload would replace that ladder with an
     empty canvas */
  const roadmaps = await api('/roadmaps', { headers: authHeaders(student) });
  assert.equal(roadmaps.status, 200, JSON.stringify(roadmaps.body));
  assert.equal(roadmaps.body.count, 0, 'enrolling is not saving a plan');

  /* a second track moves the answer instead of piling up a second one */
  const second = await api('/tracks/enroll', {
    method: 'POST', headers: authHeaders(student), body: JSON.stringify({ track: 'fullstack-web' }),
  });
  assert.equal(second.status, 200, JSON.stringify(second.body));
  assert.equal(second.body.previousTrack, 'fintech');
  assert.equal(second.body.track, 'fullstack-web');
  assert.equal(second.body.changed, true);
  const after = await api('/auth/me', { headers: authHeaders(student) });
  assert.equal(after.body.user.onboarding.careerTrack, 'fullstack-web');

  /* enrolling in the track the account is already on is a no-op that still answers */
  const again = await api('/tracks/enroll', {
    method: 'POST', headers: authHeaders(student), body: JSON.stringify({ track: 'fullstack-web' }),
  });
  assert.equal(again.status, 200, JSON.stringify(again.body));
  assert.equal(again.body.changed, false);
  assert.equal(again.body.previousTrack, 'fullstack-web');
});

test('no session is a 401, and a signed-in account of another kind is told so without being asked to sign in', async () => {
  const anonymous = await api('/tracks/enroll', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ track: 'fintech' }),
  });
  assert.equal(anonymous.status, 401, JSON.stringify(anonymous.body));

  const employer = await register('employer');
  const refused = await api('/tracks/enroll', {
    method: 'POST', headers: authHeaders(employer), body: JSON.stringify({ track: 'fintech' }),
  });
  assert.equal(refused.status, 403, JSON.stringify(refused.body));
  assert.match(refused.body.error, /belongs to a student account/);
  assert.match(refused.body.error, /an employer account/);
  assert.doesNotMatch(refused.body.error, /sign in/i,
    'a signed-in account is never told to sign in: that sentence was the whole complaint');

  /* and nothing was written for that account */
  const rows = await queryAll('SELECT career_track FROM student_profiles WHERE account_id = ?', [employer.id]);
  assert.equal(rows.length, 0, 'a refused enrolment stores nothing');
});

test('a track that is not a name is refused before it reaches the account', async () => {
  const student = await register();
  const blank = await api('/tracks/enroll', {
    method: 'POST', headers: authHeaders(student), body: JSON.stringify({ track: '   ' }),
  });
  assert.equal(blank.status, 400, JSON.stringify(blank.body));

  const notText = await api('/tracks/enroll', {
    method: 'POST', headers: authHeaders(student), body: JSON.stringify({ track: ['fintech'] }),
  });
  assert.equal(notText.status, 400, JSON.stringify(notText.body));

  const unknownKey = await api('/tracks/enroll', {
    method: 'POST', headers: authHeaders(student), body: JSON.stringify({ track: 'fintech', trackSlug: 'fintech' }),
  });
  assert.equal(unknownKey.status, 400, JSON.stringify(unknownKey.body));
  assert.match(unknownKey.body.error, /trackSlug/, 'a key this route does not read is named back');
});
