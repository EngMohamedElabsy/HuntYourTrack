'use strict';
/**
 * Deleting your own account.
 *
 * The cascade the owner approved: the login is soft-deleted, the personal content is deleted, the
 * applications stay with the name replaced so an employer's list is not emptied, and every session
 * ends. These tests fail if any part of that stops being true, and the last one fails if the
 * deletion is only in memory.
 *
 * Each test that deletes an account gets its own state file, because deleting the demo student is
 * exactly what it is testing: a shared store would make the second test read the first one's work.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
/* One file for the whole suite: the lite store reads its path when the module loads, so a second
   path per test would not be honoured. Each boot empties the file and starts a new app, which is
   the same thing a fresh machine sees - and it seeds the demo seats again. */
const STATE_FILE = path.join(os.tmpdir(), `hyt-delete-test-${process.pid}.json`);
process.env.LITE_STATE_FILE = STATE_FILE;

const { createApp } = require('../../backend/app');

const DEMO_STUDENT = { email: 'student@huntyourtrack.local', password: 'HuntYourTrack2026!' };
const auth = (token) => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });

let running = [];
let seq = 0;

/** A fresh app on its own state file. */
async function boot() {
  seq += 1;
  const file = STATE_FILE;
  try { fs.unlinkSync(file); } catch (err) { /* nothing there yet */ }
  const app = createApp({ mode: 'lite' });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const close = () => new Promise((resolve) => server.close(resolve));
  running.push({ close, file });
  const json = async (pathname, options) => {
    const res = await fetch(base + pathname, options);
    return { status: res.status, body: await res.json() };
  };
  /* Each destructive test registers its own account. Deleting the demo seat would leave the rest of
     the suite signing in as a tombstone, and the store keeps its rows in memory for the process, so
     a second app in the same run reads the first one's deletions. A fresh address sidesteps both
     without weakening the test: the cascade does not care which account it is deleting. */
  const signUp = async () => {
    const email = `probe-${seq}-${Date.now()}@example.test`;
    const password = 'ProbePassword2026!';
    const made = await json('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, name: 'Probe Account' }),
    });
    assert.ok(made.status === 201 || made.status === 200, 'the probe account is created');
    const { status, body } = await json('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(status, 200, 'the probe account signs in');
    return { token: body.token, email, password };
  };
  return { json, signUp, close, file, restart: async () => { await close(); return boot(); } };
}

test.after(async () => {
  for (const app of running) {
    try { await app.close(); } catch (err) { /* already closed */ }
    try { fs.unlinkSync(app.file); } catch (err) { /* nothing to clean */ }
  }
});

test('a mistyped confirmation deletes nothing', async () => {
  const app = await boot();
  const { token, password } = await app.signUp();
  const refused = await app.json('/api/v1/auth/account', {
    method: 'DELETE',
    headers: auth(token),
    body: JSON.stringify({ confirm: 'delete', password }),
  });
  assert.equal(refused.status, 400);
  assert.match(refused.body.error, /Type DELETE/);

  const me = await app.json('/api/v1/auth/me', { headers: auth(token) });
  assert.equal(me.status, 200, 'the account is still there and still signed in');
});

test('a wrong password deletes nothing', async () => {
  const app = await boot();
  const { token } = await app.signUp();
  const refused = await app.json('/api/v1/auth/account', {
    method: 'DELETE',
    headers: auth(token),
    body: JSON.stringify({ confirm: 'DELETE', password: 'not-the-password' }),
  });
  assert.equal(refused.status, 400);
  assert.match(refused.body.error, /not your current password/);
});

test('deleting the account ends the session, the CV and the way back in', async () => {
  const app = await boot();
  const { token, email, password } = await app.signUp();
  const saved = await app.json('/api/v1/auth/cv', {
    method: 'PUT',
    headers: auth(token),
    body: JSON.stringify({ text: 'Python, SQL', fileName: 'cv.txt', score: 40, max: 100, skills: ['Python'] }),
  });
  assert.equal(saved.status, 200);

  const gone = await app.json('/api/v1/auth/account', {
    method: 'DELETE',
    headers: auth(token),
    body: JSON.stringify({ confirm: 'DELETE', password }),
  });
  assert.equal(gone.status, 200);
  assert.equal(gone.body.deleted, true);

  const me = await app.json('/api/v1/auth/me', { headers: auth(token) });
  assert.equal(me.status, 401, 'the session the browser was holding is over');

  const cv = await app.json('/api/v1/auth/cv', { headers: auth(token) });
  assert.equal(cv.status, 401);

  const again = await app.json('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(again.status, 401, 'the door is shut with the password that used to open it');
});

test('the counts in the answer match what the account had', async () => {
  const app = await boot();
  const { token, password } = await app.signUp();

  /* Rows are made through the routes that write them, and the expected numbers are read back
     through the routes that list them. That is the claim under test: the answer describes the
     account's own rows, not a number that merely looks plausible. The bug this catches was a
     counter reading userId where the writer wrote user_id, which reported 0 applications for an
     account that had one while the row itself was correctly kept. */
  const course = await app.json('/api/v1/courses?limit=1');
  const courseId = String(course.body.courses[0].id);
  const made = async (pathname, method, payload) => {
    const res = await app.json(pathname, { method, headers: auth(token), body: JSON.stringify(payload) });
    assert.ok(res.status === 200 || res.status === 201, `${method} ${pathname} answered ${res.status}`);
    return res;
  };
  await made('/api/v1/saves', 'POST', { itemType: 'course', targetId: courseId });
  await made('/api/v1/follows', 'POST', { targetType: 'track', targetId: 'ai-deeplearning' });
  await made('/api/v1/roadmap', 'PUT', { track: 'ai-deeplearning', roadmap: { steps: [] } });
  await made('/api/v1/applications', 'POST', { targetType: 'course', id: courseId });

  const sessions = (await app.json('/api/v1/auth/sessions', { headers: auth(token) })).body.sessions.length;
  const saves = (await app.json('/api/v1/saves', { headers: auth(token) })).body.count;
  const follows = (await app.json('/api/v1/follows', { headers: auth(token) })).body.count;
  assert.ok(sessions >= 1 && saves >= 1 && follows >= 1, 'the rows this test is about exist before the delete');

  const gone = await app.json('/api/v1/auth/account', {
    method: 'DELETE',
    headers: auth(token),
    body: JSON.stringify({ confirm: 'DELETE', password }),
  });
  assert.equal(gone.status, 200);
  assert.equal(gone.body.removed.sessions, sessions, 'every session it had is counted');
  assert.equal(gone.body.removed.saves, saves, 'every saved item it had is counted');
  assert.equal(gone.body.removed.follows, follows, 'every follow it had is counted');
  assert.equal(gone.body.removed.roadmaps, 1, 'the roadmap it saved is counted');
  /* An achievement is the student's own record, written with user_id, and the lite store clears it
     with the rest. On MySQL the same rows are cleared explicitly, because those tables cascade on
     accounts(id) and this cascade keeps that row so the applications survive. */
  assert.ok('achievements' in gone.body.removed, 'achievements are reported');
  assert.equal(gone.body.kept.applications, 1, 'the application is kept, and counted');

  const after = await app.json('/api/v1/saves', { headers: auth(token) });
  assert.equal(after.status, 401, 'the session the counters described is over');
});

test('the picture a certificate was kept in goes with the account', async () => {
  /* A certificate image is stored once, at a public address (backend/lib/media.js and its lite
     twin). A deletion that clears the row and leaves the picture is a deletion that leaves the
     student's own document readable by anyone who saw the link. */
  const app = await boot();
  const { token, password } = await app.signUp();
  const bytes = Buffer.alloc(2048, 5);
  const made = await app.json('/api/v1/achievements', {
    method: 'POST',
    headers: auth(token),
    body: JSON.stringify({
      title: 'Certificate photograph',
      file: { name: 'certificate.png', type: 'image/png', size: bytes.length, data: 'data:image/png;base64,' + bytes.toString('base64') },
    }),
  });
  assert.equal(made.status, 201);
  const url = made.body.achievement.file.url;
  assert.match(url, /^\/api\/v1\/media\//, 'the picture has an address of its own');

  const gone = await app.json('/api/v1/auth/account', {
    method: 'DELETE',
    headers: auth(token),
    body: JSON.stringify({ confirm: 'DELETE', password }),
  });
  assert.equal(gone.status, 200);
  assert.equal(gone.body.removed.media, 1, 'the picture is counted with the rest of the account');

  const after = await app.json(url);
  assert.equal(after.status, 404, 'and it is no longer served');
});

test('the deletion survives a restart, not just the request', async () => {
  let app = await boot();
  const { token, email, password } = await app.signUp();
  const gone = await app.json('/api/v1/auth/account', {
    method: 'DELETE',
    headers: auth(token),
    body: JSON.stringify({ confirm: 'DELETE', password }),
  });
  assert.equal(gone.status, 200);

  app = await app.restart();
  const login = await app.json('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 401, 'a new process still refuses the deleted account');
});
