'use strict';
/**
 * Registration refusals, as a table of answers rather than as six separate "does it 400" checks.
 *
 *   npx node --test tests/register-refusals.test.js
 *
 * The question each case answers is not "was the request refused" but "could a client tell which
 * implementation it is talking to from the answer". Three of them answer POST /auth/register: the
 * API router for the MySQL stack, the lite router for the file-backed one, and the demo session
 * the static build runs in the browser. They used to disagree on four of these - an unknown role
 * refused in one and silently turned into a student in the others, a missing name refused in two
 * and invented from the email address in the third, a 121-character name refused in one and
 * accepted in the rest, and an empty field answered with two different sentences.
 *
 * The table lives in tests/fixtures/register-refusal-cases.js because it is the contract all
 * three have to meet, not this suite's private expectation: the demo is checked against the same
 * file by a browser run, so a sentence cannot drift in one implementation without the other
 * failing.
 *
 * This suite boots lite mode, because that is the mode a test can start here. The API router's
 * path is the same table, read rather than run: it needs MySQL, and its four sentences are in
 * backend/routes/auth.api.routes.js next to the checks.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
/* This table registers one fresh address per case, which is more than the account endpoints'
   rate limit allows from one address in an hour (backend/app.js, docs/api/contract.md §9).
   The limits are exercised on their own in tests/rate-limit.test.js. */
process.env.RATE_LIMIT_OFF = '1';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-register-refusals-${process.pid}.json`);

const { createApp } = require('../backend/app');
const { CASES } = require('./fixtures/register-refusal-cases');

let server;
let base;

test.before(async () => {
  const app = createApp({ mode: 'lite' });
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  try { fs.unlinkSync(process.env.LITE_STATE_FILE); } catch (err) { /* nothing to clean */ }
});

let counter = 0;
function freshEmail() {
  counter += 1;
  return `refusal-${process.pid}-${counter}-${Date.now()}@hyt.test`;
}

async function register(body) {
  const res = await fetch(base + '/api/v1/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  let json = null;
  try { json = await res.json(); } catch (err) { /* a refusal always has a body */ }
  return { status: res.status, error: json && json.error, user: json && json.user };
}

for (const testCase of CASES) {
  test(testCase.name, async () => {
    const answer = await register(testCase.body(freshEmail()));
    assert.equal(answer.status, testCase.status, `${testCase.name}: status`);
    assert.equal(answer.error, testCase.error, `${testCase.name}: sentence, word for word`);
    assert.equal(answer.user, undefined, `${testCase.name}: no account may be created`);
  });
}

test('a valid registration still goes through, with the role that was asked for', async () => {
  const student = await register({ name: 'Real Student', email: freshEmail(), password: 'Password123!', role: 'student' });
  assert.equal(student.status, 201);
  assert.equal(student.user.role, 'student');
  assert.equal(student.user.name, 'Real Student');

  const employer = await register({ name: 'Real Employer', email: freshEmail(), password: 'Password123!', role: 'employer' });
  assert.equal(employer.status, 201);
  assert.equal(employer.user.role, 'employer');

  /* No role at all is a student: the form is allowed to leave the field out, and that default is
     the one thing here that is not a refusal. */
  const omitted = await register({ name: 'No Role', email: freshEmail(), password: 'Password123!' });
  assert.equal(omitted.status, 201);
  assert.equal(omitted.user.role, 'student');
});

test('a name is stored as it was typed, and nothing is filled in on the student behalf', async () => {
  const email = freshEmail();
  const created = await register({ name: 'Yara Fouad', email, password: 'Password123!', role: 'student' });
  assert.equal(created.status, 201);
  assert.equal(created.user.name, 'Yara Fouad', 'the name on the account is the one that was typed');
  assert.notEqual(created.user.name, email.split('@')[0], 'the address local part is not a name');
});
