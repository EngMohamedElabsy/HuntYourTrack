'use strict';
/**
 * A person's page answers the skills their roadmap earned, and only the ones they still show.
 *
 * The skills a finished step earns are a record on the account, not a line in the snapshot the
 * person published. Two routes print that record - GET /people/:id for a signed-in reader and
 * GET /people/:id/public for a stranger who opened a link - and they have to answer the same rows,
 * because a person's page read by a company and the same page read by a classmate cannot be two
 * different pictures of the same person.
 *
 * The third rule is the audience: a row the account narrowed to a smaller audience is answered by
 * neither route. The filter lives in one place (backend/lib/roadmap-skills.js readForPerson) and
 * this suite is what proves the routes go through it rather than reading the table themselves.
 *
 * Needs MySQL and MongoDB; tests/run-api-if-databases.js runs it when both answer.
 *
 *   node --test tests/roadmap-skills-person-db.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { uniqueUsername } = require('../../backend/lib/accounts');
const SHARE = require('../../frontend/js/profile-share');

const { createApp } = require('../../backend/app');
const mongo = require('../../backend/db/mongo');
const { pool, queryAll } = require('../../backend/db/mysql');

let server;
let base;
const created = [];

/* A step whose two courses both publish skills, and the course this account names for it. The pair
   is checked for membership against the ladder by the award itself, so a step that did not list
   this course would earn nothing and this suite would fail on an empty list rather than on a lie. */
const STEP = 'step:general:1:3';
const COURSE = 'course-massachusetts-institute--1d4b9a';
const SKILL = 'Algorithms';

async function api(path, options = {}) {
  const response = await fetch(base + path, options);
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: response.status, body };
}

async function makeStudent(label) {
  const email = `person-skills-${label}-${crypto.randomBytes(4).toString('hex')}@huntyourtrack.test`;
  const password = 'TestPass123!';
  const hash = await bcrypt.hash(password, 4);
  const result = await queryAll(
    `INSERT INTO accounts (uuid, username, email, password_hash, full_name, role, faculty, department)
     VALUES (?, ?, ?, ?, ?, 'student', 'computers-ai', 'Computer Science')`,
    [crypto.randomUUID(), await uniqueUsername(email), email, hash, `Skills ${label}`]
  );
  created.push(result.insertId);
  const login = await api('/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200, `login failed: ${JSON.stringify(login.body)}`);
  return { id: result.insertId, token: login.body.token, uuid: login.body.user.id };
}

const auth = (user) => ({ Authorization: `Bearer ${user.token}` });

test.before(async () => {
  await mongo.connect();
  const app = createApp();
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

test.after(async () => {
  if (created.length) {
    const ids = created.map(() => '?').join(',');
    await queryAll(`DELETE FROM student_skills WHERE account_id IN (${ids})`, created);
    await queryAll(`DELETE FROM user_roadmaps WHERE user_id IN (${ids})`, created);
    await queryAll(`DELETE FROM profile_publications WHERE account_id IN (${ids})`, created);
    await queryAll(`DELETE FROM accounts WHERE id IN (${ids})`, created);
  }
  await new Promise((resolve) => server.close(resolve));
  await mongo.close();
  /* The pool holds the event loop open, and a suite that never exits is a suite that hangs CI. */
  try { await pool.end(); } catch (err) { /* nothing was open */ }
});

/* One student who finished the step above and named its course, with a published profile: the
   account whose page both routes are asked about. */
async function studentWithASkill(label) {
  const student = await makeStudent(label);
  const saved = await api('/roadmap', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...auth(student) },
    body: JSON.stringify({
      track: 'general',
      roadmap: {
        ids: [STEP],
        done: { [STEP]: { at: '2026-12-17' } },
        stepCourses: { [STEP]: COURSE },
        folderName: `Skills ${label}`,
      },
    }),
  });
  assert.equal(saved.status, 200, `save failed: ${JSON.stringify(saved.body)}`);

  const mine = await api('/roadmap/skills', { headers: auth(student) });
  assert.equal(mine.status, 200);
  assert.equal(mine.body.count, 1, `the step should have awarded one skill, got ${JSON.stringify(mine.body.skills)}`);
  assert.equal(mine.body.skills[0].skill, SKILL);

  const payload = SHARE.encode({ name: `Skills ${label}`, track: 'general', steps: 1, done: 1 });
  const published = await api('/profile/publish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...auth(student) },
    body: JSON.stringify({ payload }),
  });
  assert.equal(published.status, 201, `publish failed: ${JSON.stringify(published.body)}`);
  return student;
}

const rowsOf = (body) => (body && Array.isArray(body.skills) ? body.skills : []).map((row) => ({
  skill: row.skill, step: row.step, courseId: row.courseId,
}));

test('a stranger and a signed-in reader are answered the same skills for the same person', async () => {
  const student = await studentWithASkill('shared');
  const viewer = await makeStudent('viewer');

  const stranger = await api(`/people/${student.uuid}/public`);
  assert.equal(stranger.status, 200);
  assert.deepEqual(rowsOf(stranger.body), [{ skill: SKILL, step: STEP, courseId: COURSE }],
    'the public read answers the row the roadmap awarded, with the step and course it came from');
  assert.ok(stranger.body.published && stranger.body.published.id, 'and the published profile travels beside it');

  const signedIn = await api(`/people/${student.uuid}`, { headers: auth(viewer) });
  assert.equal(signedIn.status, 200);
  assert.deepEqual(rowsOf(signedIn.body), rowsOf(stranger.body),
    'the signed-in read answers the same rows, so one page cannot be two pictures of a person');
});

test('a skill the account narrowed to a smaller audience is answered by neither route', async () => {
  const student = await studentWithASkill('narrowed');
  const viewer = await makeStudent('viewer2');

  await queryAll("UPDATE student_skills SET audience = 'followers' WHERE account_id = ?", [student.id]);

  const stranger = await api(`/people/${student.uuid}/public`);
  assert.equal(stranger.status, 200, 'the link still opens: narrowing a skill does not unpublish a profile');
  assert.deepEqual(rowsOf(stranger.body), [], 'a stranger is shown no row the account narrowed');

  const signedIn = await api(`/people/${student.uuid}`, { headers: auth(viewer) });
  assert.equal(signedIn.status, 200);
  assert.deepEqual(rowsOf(signedIn.body), [], 'and neither is a signed-in reader: one filter, both routes');

  const mine = await api('/roadmap/skills', { headers: auth(student) });
  assert.equal(mine.body.count, 1, 'the owner still holds the row: narrowing an audience hides it, it does not delete it');
});

test('skills follow the profile switch: an account that never published is answered none', async () => {
  const quiet = await makeStudent('quiet');
  const viewer = await makeStudent('viewer3');
  await api('/roadmap', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...auth(quiet) },
    body: JSON.stringify({
      track: 'general',
      roadmap: { ids: [STEP], done: { [STEP]: { at: '2026-12-17' } }, stepCourses: { [STEP]: COURSE }, folderName: 'Quiet' },
    }),
  });

  const stranger = await api(`/people/${quiet.uuid}/public`);
  assert.equal(stranger.status, 404, 'a profile nobody switched on is not open to a stranger');

  const signedIn = await api(`/people/${quiet.uuid}`, { headers: auth(viewer) });
  assert.equal(signedIn.status, 200, 'the directory row is still there');
  assert.equal(signedIn.body.person.name, 'Skills quiet');
  assert.strictEqual(signedIn.body.published, null);
  assert.deepEqual(rowsOf(signedIn.body), [],
    'a skill earned on a plan is at least as personal as the bio beside it: no publication, no skills to another reader');

  /* The owner still holds the record and still reads it on their own page. */
  const mine = await api('/roadmap/skills', { headers: auth(quiet) });
  assert.equal(mine.body.count, 1, 'the row exists; the switch is what another reader is refused');
});

test('publishing again brings the same rows back to a reader: the round trip the default rests on', async () => {
  const student = await studentWithASkill('round-trip');
  const viewer = await makeStudent('viewer5');

  const first = await api(`/people/${student.uuid}`, { headers: auth(viewer) });
  assert.deepEqual(rowsOf(first.body), [{ skill: SKILL, step: STEP, courseId: COURSE }], 'published: a reader is answered the row');

  const off = await api('/profile/publish', { method: 'DELETE', headers: auth(student) });
  assert.equal(off.status, 200);

  const stranger = await api(`/people/${student.uuid}/public`);
  assert.equal(stranger.status, 404, 'unpublished: a stranger is answered nothing at all');
  const hidden = await api(`/people/${student.uuid}`, { headers: auth(viewer) });
  assert.deepEqual(rowsOf(hidden.body), [], 'unpublished: a signed-in reader is answered no row either');

  /* The same snapshot, published again: the account gets its page and its skills back without
     re-earning anything, which is what makes "hidden for a day" a reversible state. */
  const payload = SHARE.encode({ name: 'Skills round-trip', track: 'general', steps: 1, done: 1 });
  const again = await api('/profile/publish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...auth(student) },
    body: JSON.stringify({ payload }),
  });
  assert.equal(again.status, 201, `republish failed: ${JSON.stringify(again.body)}`);

  const restored = await api(`/people/${student.uuid}`, { headers: auth(viewer) });
  assert.deepEqual(rowsOf(restored.body), rowsOf(first.body), 'published again: the same rows, the same step, the same course');
  const restoredStranger = await api(`/people/${student.uuid}/public`);
  assert.equal(restoredStranger.status, 200);
  assert.deepEqual(rowsOf(restoredStranger.body), rowsOf(first.body), 'and the public route agrees with the signed-in one');
});

test('revoking the publication hides the skills again, without deleting them', async () => {
  const student = await studentWithASkill('revoked');
  const viewer = await makeStudent('viewer4');

  const before = await api(`/people/${student.uuid}`, { headers: auth(viewer) });
  assert.equal(rowsOf(before.body).length, 1);

  const revoked = await api('/profile/publish', { method: 'DELETE', headers: auth(student) });
  assert.equal(revoked.status, 200, `unpublish failed: ${JSON.stringify(revoked.body)}`);
  assert.equal(revoked.body.unpublished, true);

  const stranger = await api(`/people/${student.uuid}/public`);
  assert.equal(stranger.status, 404, 'the link stops opening the profile');

  const after = await api(`/people/${student.uuid}`, { headers: auth(viewer) });
  assert.equal(after.status, 200);
  assert.strictEqual(after.body.published, null);
  assert.deepEqual(rowsOf(after.body), [], 'and the skills stop with it, which is the safe direction to be wrong in');

  const mine = await api('/roadmap/skills', { headers: auth(student) });
  assert.equal(mine.body.count, 1, 'the owner keeps the record and can publish again to get it back');
});
