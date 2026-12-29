'use strict';
/**
 * The onboarding answers, end to end through the API: what the wizard collects has to reach the
 * account and come back on /auth/me, in lite mode as well as full mode (the same three names ride
 * on student_profiles there and on the user row here).
 *
 *   npx node --test tests/onboarding.test.js
 *
 * Issues #699/#700: the wizard asked for a starting path, a track and skills, and nothing showed
 * them anywhere. This is the round trip that makes them worth collecting.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-onboarding-test-${process.pid}.json`);

const { createApp } = require('../../backend/app');

let server;
let base;

/* The boot is bounded on purpose. This file is the suite's only one that starts the app and then
 * waits on it, and every wait below it is a fetch with no timeout of its own: when the app did not
 * come up in CI the file printed nothing at all and the job sat silent until the action's ten minute
 * limit, which named no cause. A bounded boot fails in twenty seconds and says what happened,
 * including whatever the app logged while it was starting. */
test.before(async () => {
  const bootLog = [];
  const capture = (...args) => { bootLog.push(args.map((a) => (a && a.stack) || String(a)).join(' ')); };
  const origError = console.error;
  const origWarn = console.warn;
  console.error = (...a) => { capture(...a); origError(...a); };
  console.warn = (...a) => { capture(...a); origWarn(...a); };
  const didNotComeUp = (why) => new Error('the app did not come up: ' + why
    + (bootLog.length ? '\nwhat it logged while starting:\n' + bootLog.join('\n') : '\n(it logged nothing while starting)'));
  let app;
  try {
    app = createApp({ mode: 'lite' });
  } catch (err) {
    console.error = origError; console.warn = origWarn;
    throw didNotComeUp('createApp threw: ' + ((err && err.stack) || err));
  }
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(didNotComeUp('it did not bind 127.0.0.1 within 20000ms')), 20000);
    server = app.listen(0, '127.0.0.1', () => { clearTimeout(timer); resolve(); });
    server.on('error', (err) => { clearTimeout(timer); reject(didNotComeUp('listen failed: ' + ((err && err.stack) || err))); });
  }).catch((err) => { console.error = origError; console.warn = origWarn; throw err; });
  console.error = origError; console.warn = origWarn;
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  try { fs.unlinkSync(process.env.LITE_STATE_FILE); } catch (err) { /* nothing to clean */ }
});

async function json(pathname, options) {
  const res = await fetch(base + pathname, options);
  return { status: res.status, body: await res.json() };
}

function authed(token) {
  return { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token };
}

async function newStudent(tag) {
  const email = `${tag}-${process.pid}-${Date.now()}@hyt.test`;
  const { status, body } = await json('/api/v1/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Nour Hany',
      email,
      password: 'StudentPass2026!',
      role: 'student',
      faculty: 'computers',
      department: 'CS',
    }),
  });
  assert.equal(status, 201, 'a student account registers');
  return { token: body.token, user: body.user };
}

test('a new account answers null, not an empty object, before the wizard', async () => {
  const { token } = await newStudent('fresh');
  const me = await json('/api/v1/auth/me', { headers: authed(token) });
  assert.equal(me.status, 200);
  assert.strictEqual(me.body.user.onboarding, null, 'not answered is null: a page has to be able to say so');
});

test('the answers are stored on the account and read back on /auth/me', async () => {
  const { token } = await newStudent('answered');
  const save = await json('/api/v1/auth/onboarding', {
    method: 'PUT',
    headers: authed(token),
    body: JSON.stringify({ path: 'experienced', careerTrack: 'Data Engineering', skills: ['Python', 'SQL', 'Python', ''] }),
  });
  assert.equal(save.status, 200);
  assert.deepEqual(save.body.onboarding, {
    path: 'experienced',
    careerTrack: 'Data Engineering',
    skills: ['Python', 'SQL'],
  }, 'duplicates and blanks are dropped, and the answer is echoed back');

  const me = await json('/api/v1/auth/me', { headers: authed(token) });
  assert.deepEqual(me.body.user.onboarding, save.body.onboarding, 'the account is the record, not the browser');

  const again = await json('/api/v1/auth/onboarding', {
    method: 'PUT',
    headers: authed(token),
    body: JSON.stringify({ path: 'beginner', careerTrack: '', skills: [] }),
  });
  assert.equal(again.status, 200);
  const reread = await json('/api/v1/auth/me', { headers: authed(token) });
  assert.equal(reread.body.user.onboarding.path, 'beginner', 'answering again replaces the answers');
});

test('the wizard fills a faculty the account has none of', async () => {
  const email = `nofac-${process.pid}-${Date.now()}@hyt.test`;
  const reg = await json('/api/v1/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Nour Hany', email, password: 'StudentPass2026!', role: 'student' }),
  });
  assert.equal(reg.status, 201, 'a student registers without naming a faculty');
  const save = await json('/api/v1/auth/onboarding', {
    method: 'PUT',
    headers: authed(reg.body.token),
    body: JSON.stringify({ path: 'beginner', careerTrack: '', skills: ['Python'], faculty: 'law' }),
  });
  assert.equal(save.status, 200);
  const me = await json('/api/v1/auth/me', { headers: authed(reg.body.token) });
  assert.equal(me.body.user.faculty, 'law', 'an empty faculty is filled from the wizard');
});

test('the wizard never overwrites a faculty the account already has', async () => {
  const { token } = await newStudent('hasfac');
  const save = await json('/api/v1/auth/onboarding', {
    method: 'PUT',
    headers: authed(token),
    body: JSON.stringify({ path: 'beginner', careerTrack: '', skills: [], faculty: 'law' }),
  });
  assert.equal(save.status, 200, 'the answers themselves are still accepted');
  const me = await json('/api/v1/auth/me', { headers: authed(token) });
  assert.equal(me.body.user.faculty, 'computers', 'a faculty the account already had is left alone');
});

test('a path the product does not have is refused, not stored', async () => {
  const { token } = await newStudent('badpath');
  const bad = await json('/api/v1/auth/onboarding', {
    method: 'PUT',
    headers: authed(token),
    body: JSON.stringify({ path: 'expert', careerTrack: 'x', skills: ['Python'] }),
  });
  assert.equal(bad.status, 400);
  const me = await json('/api/v1/auth/me', { headers: authed(token) });
  assert.strictEqual(me.body.user.onboarding, null, 'a refused answer leaves the account unanswered');
});

test('answering needs a session', async () => {
  const anonymous = await json('/api/v1/auth/onboarding', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: 'beginner' }),
  });
  assert.equal(anonymous.status, 401);
});
