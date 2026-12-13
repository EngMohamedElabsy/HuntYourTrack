'use strict';
/**
 * The For you profile is the account's, not the browser's.
 *
 * It lived in localStorage, so a student who set it on one machine opened For you on another and
 * found the section with all its controls and no cards. The route is what makes the second machine
 * read the same profile, so these hold the parts that would quietly break it: a profile saved on
 * one session is read back on another, another account reads nothing, the fields are bounded and
 * unknown keys dropped, and the CV's text and file never reach the row.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const STATE_FILE = path.join(os.tmpdir(), `hyt-for-you-profile-${process.pid}.json`);

process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = STATE_FILE;

const { createApp } = require('../backend/app');

const PASSWORD = 'HuntYourTrack2026!';

function start() {
  fs.rmSync(STATE_FILE, { force: true });
  const server = createApp({ mode: 'lite' }).listen(0, '127.0.0.1');
  return new Promise((resolve) => {
    server.once('listening', () => {
      resolve({ server, base: 'http://127.0.0.1:' + server.address().port });
    });
  });
}

async function register(base, email) {
  const res = await fetch(base + '/api/v1/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'For You Student', email, password: PASSWORD, role: 'student' })
  });
  const body = await res.json();
  assert.strictEqual(res.status, 201, 'the account is created: ' + JSON.stringify(body));
  const token = body.token || (body.session && body.session.token);
  assert.ok(token, 'registration answers with a token');
  return token;
}

async function signIn(base, email) {
  const res = await fetch(base + '/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD })
  });
  const body = await res.json();
  assert.strictEqual(res.status, 200, 'the same account signs in again: ' + JSON.stringify(body));
  const token = body.token || (body.session && body.session.token);
  assert.ok(token, 'login answers with a token');
  return token;
}

function put(base, token, profile) {
  return fetch(base + '/api/v1/auth/for-you', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(profile)
  });
}

function get(base, token) {
  return fetch(base + '/api/v1/auth/for-you', { headers: { Authorization: 'Bearer ' + token } });
}

test('a profile saved on one session is read back on another', async (t) => {
  const { server, base } = await start();
  t.after(() => server.close());
  const email = 'for.you.' + Date.now() + '@university.edu.eg';
  const first = await register(base, email);

  const saved = await put(base, first, {
    targetRole: 'Data Analyst',
    skills: ['SQL', 'Python', 'Excel'],
    country: 'Egypt',
    city: 'Damanhur',
    level: 'Beginner',
    languages: ['English', 'Arabic'],
    cvFound: ['sql', 'python']
  });
  assert.strictEqual(saved.status, 200);

  const second = await signIn(base, email);
  const read = await get(base, second);
  assert.strictEqual(read.status, 200);
  const body = await read.json();
  assert.ok(body.profile, 'the second session reads a profile');
  assert.strictEqual(body.profile.targetRole, 'Data Analyst');
  assert.deepStrictEqual(body.profile.skills, ['SQL', 'Python', 'Excel']);
  assert.deepStrictEqual(body.profile.languages, ['English', 'Arabic']);
  assert.deepStrictEqual(body.profile.cvFound, ['sql', 'python']);
  assert.strictEqual(body.profile.city, 'Damanhur');
});

test('another account reads nothing of it', async (t) => {
  const { server, base } = await start();
  t.after(() => server.close());
  const stamp = Date.now();
  const mine = await register(base, 'mine.' + stamp + '@university.edu.eg');
  await put(base, mine, { targetRole: 'Data Analyst', skills: ['SQL'] });
  const other = await register(base, 'other.' + stamp + '@university.edu.eg');
  const body = await (await get(base, other)).json();
  assert.strictEqual(body.profile, null, 'an account with no profile of its own reads nothing');
});

test('the fields are bounded and unknown keys are dropped', async (t) => {
  const { server, base } = await start();
  t.after(() => server.close());
  const email = 'bounds.' + Date.now() + '@university.edu.eg';
  const token = await register(base, email);

  const saved = await put(base, token, {
    targetRole: 'x'.repeat(400),
    skills: Array.from({ length: 80 }, (_, i) => 'skill-' + i),
    cvText: 'the whole CV, which must not be stored',
    cvFile: 'my-cv.pdf',
    somethingElse: { nested: true }
  });
  assert.strictEqual(saved.status, 200);

  const body = await (await get(base, token)).json();
  assert.strictEqual(body.profile.targetRole.length, 120, 'the target role is cut to its bound');
  assert.strictEqual(body.profile.skills.length, 40, 'the skill list is capped');
  assert.strictEqual(body.profile.cvText, undefined, 'no CV text is stored');
  assert.strictEqual(body.profile.cvFile, undefined, 'no CV file is stored');
  assert.strictEqual(body.profile.somethingElse, undefined, 'unknown keys are dropped');
});
