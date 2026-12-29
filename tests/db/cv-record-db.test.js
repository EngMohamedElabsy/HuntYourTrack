'use strict';
/**
 * The CV record, against real MySQL.
 *
 * Three things a student means by "my CV": the file they gave us, the skills found in it, and the
 * track it points at. The lite suite (tests/cv-persistence.test.js) holds the same behaviour against
 * the JSON store; this file holds the half only a database can answer - that the bytes are a row in
 * cv_files, that the track is a column on student_profiles, and that career_track follows the CV
 * that is on the account.
 *
 * Runs behind tests/run-api-if-databases.js, which skips it when MySQL is not up.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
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

const authHeaders = (user) => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${user.token}` });

async function register() {
  const email = `cv-record-${crypto.randomBytes(4).toString('hex')}@huntyourtrack.test`;
  const res = await api('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'CV Owner', email, password: 'TestPass123!', role: 'student' }),
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const rows = await queryAll('SELECT id FROM app_users WHERE email = ?', [email]);
  createdUsers.push({ id: rows[0].id, email });
  return { token: res.body.token, id: rows[0].id };
}

test.before(async () => {
  const app = createApp({ mode: 'full' });
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

test.after(async () => {
  for (const user of createdUsers) {
    /* The rows this file made are the test's own: an account, its CV file and its profile. */
    await queryAll('DELETE FROM cv_files WHERE account_id = ?', [user.id]);
    await queryAll('DELETE FROM student_profiles WHERE account_id = ?', [user.id]);
    await queryAll('DELETE FROM app_sessions WHERE user_id = ?', [user.id]);
    await queryAll('DELETE FROM app_users WHERE id = ?', [user.id]);
    await queryAll('DELETE FROM accounts WHERE email = ?', [user.email]);
  }
  await new Promise((resolve) => server.close(resolve));
  await pool.end().catch(() => {});
});

test('the uploaded file is a row in cv_files, and comes back as the same bytes', async () => {
  const user = await register();
  const bytes = Buffer.from('MOHAMED ELABSY\nPython, SQL, Machine Learning\nBSc Computer Science, 2026.\n', 'utf8');
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: 'text/plain' }), 'mohamed-cv.txt');
  form.append('score', '64');
  form.append('max', '100');
  form.append('skills', JSON.stringify(['Python', 'SQL', 'Machine Learning']));

  const saved = await fetch(base + '/auth/cv', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${user.token}` },
    body: form,
  }).then(async (r) => ({ status: r.status, body: await r.json() }));
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.equal(saved.body.cv.fileName, 'mohamed-cv.txt');

  const rows = await queryAll('SELECT filename, mime, byte_size, bytes FROM cv_files WHERE account_id = ?', [user.id]);
  assert.equal(rows.length, 1, 'one file per account');
  assert.equal(Number(rows[0].byte_size), bytes.length);
  assert.deepEqual(Buffer.from(rows[0].bytes), bytes, 'the stored bytes are the uploaded bytes');

  const file = await fetch(base + '/auth/cv/file', { headers: { Authorization: `Bearer ${user.token}` } });
  assert.equal(file.status, 200);
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), bytes);
});

test('the track is a column on the profile, and follows the second, different CV', async () => {
  const user = await register();
  const first = await api('/auth/cv', {
    method: 'PUT',
    headers: authHeaders(user),
    body: JSON.stringify({
      text: 'Data analyst: Python, SQL, pandas, Tableau.',
      fileName: 'first.txt', score: 58, max: 100, postings: 10, gaps: 8,
      skills: ['Python', 'SQL', 'pandas', 'Tableau'],
    }),
  });
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.cv.track.id, 'data-science');

  const second = await api('/auth/cv', {
    method: 'PUT',
    headers: authHeaders(user),
    body: JSON.stringify({
      text: 'Platform engineer: Kubernetes, Terraform, Docker, Linux.',
      fileName: 'second.txt', score: 33, max: 100, postings: 412, gaps: 5,
      skills: ['Kubernetes', 'Terraform', 'Docker', 'Linux'],
    }),
  });
  assert.equal(second.status, 200, JSON.stringify(second.body));
  assert.equal(second.body.cv.track.id, 'cloud-devops');

  const rows = await queryAll('SELECT career_track, career_track_source, cv_track, cv_track_name, cv_filename FROM student_profiles WHERE account_id = ?', [user.id]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].cv_track, 'cloud-devops');
  assert.equal(rows[0].career_track, 'cloud-devops', 'the account track follows the CV that is on it');
  assert.equal(rows[0].career_track_source, 'cv');
  assert.equal(rows[0].cv_filename, 'second.txt');

  /* The account read every other surface uses answers the same record. */
  const me = await api('/auth/me', { headers: authHeaders(user) });
  assert.equal(me.body.user.careerTrack, 'cloud-devops');
  assert.equal(me.body.user.cv.track.id, 'cloud-devops');
  assert.deepEqual(me.body.user.cv.skills, ['Kubernetes', 'Terraform', 'Docker', 'Linux']);
});
