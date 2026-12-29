'use strict';
/**
 * The For you profile answers on the lite stack too (US861, follow-up).
 *
 * The full-mode route keeps the profile in student_profiles (062_for_you_profile.sql). The lite
 * stack is what the product is demoed from, so a route that only exists in full mode is a feature
 * nobody can show: the page would ask, get nothing, and quietly fall back to its browser copy. This
 * holds the lite answer to the same contract - the same two verbs, the same shape, the same
 * normaliser, the same refusals, and one account's profile invisible to another.
 *
 *   node --test tests/lite-for-you-profile.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-foryou-${process.pid}.json`);
process.env.SEED_DEMO_ADMIN = 'true';
process.env.LITE_ADMIN_PASSWORD = 'HuntYourTrack2026!';

const { createApp } = require('../../backend/app');

let server;
let base;
let student;
let employer;

async function call(method, pathname, token, body) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(base + pathname, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let parsed = null;
  try { parsed = await res.json(); } catch (err) { /* a refusal need not be JSON */ }
  return { status: res.status, body: parsed };
}

async function tokenFor(email) {
  const out = await call('POST', '/api/v1/auth/login', null, { email, password: 'HuntYourTrack2026!' });
  return out.body && out.body.token;
}

test.before(async () => {
  const app = createApp({ mode: 'lite' });
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
  student = await tokenFor('student@huntyourtrack.local');
  employer = await tokenFor('employer@huntyourtrack.local');
  assert.ok(student && employer, 'the suite needs two signed-in accounts');
});

test.after(async () => {
  await new Promise((resolve) => { server.close(resolve); });
  try { fs.unlinkSync(process.env.LITE_STATE_FILE); } catch (err) { /* nothing to clean */ }
});

test('an account that has never saved one is answered with null, not an empty profile', async () => {
  const out = await call('GET', '/api/v1/profile/for-you', student);
  assert.equal(out.status, 200);
  assert.strictEqual(out.body.profile, null, 'null is what tells the page to keep its browser copy');
});

test('the profile is saved on the account and read back in the shape the page writes', async () => {
  const saved = await call('PUT', '/api/v1/profile/for-you', student, {
    targetRole: '  Data analyst ',
    skills: ['SQL', '', 'Excel'],
    country: 'Egypt',
    city: 'Cairo',
    remoteOk: false,
  });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.profile.skills, ['SQL', 'Excel'], 'the normaliser is the shared one, not a second copy');
  assert.equal(saved.body.profile.remoteOk, false);

  const read = await call('GET', '/api/v1/profile/for-you', student);
  assert.equal(read.status, 200);
  assert.equal(read.body.profile.targetRole, 'Data analyst', 'trimmed on the way in and stored that way');
  assert.deepEqual(read.body.profile.skills, ['SQL', 'Excel']);
  assert.equal(read.body.profile.city, 'Cairo');
  assert.equal(read.body.profile.remoteOk, false);
  assert.ok(read.body.profile.updatedAt, 'the record says when it was written');
});

test('saving again replaces the profile rather than merging into it', async () => {
  const out = await call('PUT', '/api/v1/profile/for-you', student, {
    targetRole: 'Backend engineer',
    skills: ['Go'],
    country: 'Egypt',
    city: 'Alexandria',
    remoteOk: true,
  });
  assert.equal(out.status, 200);
  const read = await call('GET', '/api/v1/profile/for-you', student);
  assert.equal(read.body.profile.targetRole, 'Backend engineer');
  assert.deepEqual(read.body.profile.skills, ['Go'], 'the whole profile is written, not patched');
  assert.equal(read.body.profile.remoteOk, true);
});

test('one account never reads another account\'s profile', async () => {
  const other = await call('GET', '/api/v1/profile/for-you', employer);
  assert.equal(other.status, 200);
  assert.strictEqual(other.body.profile, null);
});

test('an empty profile is refused the way the full route refuses it', async () => {
  const out = await call('PUT', '/api/v1/profile/for-you', student, { targetRole: '', skills: [], country: '', city: '' });
  assert.equal(out.status, 400);
  assert.match(String(out.body && out.body.message), /needs a target role, a skill, a country or a city/);
  const read = await call('GET', '/api/v1/profile/for-you', student);
  assert.equal(read.body.profile.targetRole, 'Backend engineer', 'the refused write changed nothing');
});

test('a request with no session gets nothing', async () => {
  const read = await call('GET', '/api/v1/profile/for-you', null);
  assert.equal(read.status, 401);
  const write = await call('PUT', '/api/v1/profile/for-you', null, { targetRole: 'Anything' });
  assert.equal(write.status, 401);
});
