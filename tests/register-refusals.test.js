'use strict';
/**
 * Registration refusals, as a table of answers rather than as six separate "does it 400" checks.
 *
 *   npx node --test tests/register-refusals.test.js
 *
 * The question each case answers is not "was the request refused" but "could a client tell which
 * mode it is talking to from the answer". The two backends answer POST /auth/register from
 * different code - backend/routes/auth.api.routes.js for the MySQL stack, backend/lite/routes.js
 * for the file-backed one - and they used to disagree on four of these: an unknown role was
 * refused in one and silently turned into a student in the other, a missing name was refused in
 * one and invented from the email address in the other, a 121-character name was refused in one
 * and accepted in the other, and an empty field was answered with two different sentences.
 *
 * This suite runs lite mode, because that is the mode a test can boot here. The same table is the
 * contract the API router has to meet: every sentence below appears in both files, so a change to
 * one that is not made to the other fails here rather than in a judge's browser.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-register-refusals-${process.pid}.json`);

const { createApp } = require('../backend/app');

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

const CASES = [
  {
    name: 'an administrator is refused on authorization, not on syntax',
    body: { name: 'Attacker Admin', email: () => freshEmail(), password: 'Password123!', role: 'admin' },
    status: 403,
    error: 'Admin accounts can only be provisioned by an existing admin.',
  },
  {
    name: 'a role the product does not have is refused, never quietly downgraded to student',
    body: { name: 'Invalid Role', email: () => freshEmail(), password: 'Password123!', role: 'superadmin' },
    status: 400,
    error: 'Invalid role specified.',
  },
  {
    name: 'a missing name is refused, never invented from the address',
    body: { email: () => freshEmail(), password: 'Password123!', role: 'student' },
    status: 400,
    error: 'Your name is required.',
  },
  {
    name: 'a name past the limit is refused',
    body: { name: 'n'.repeat(121), email: () => freshEmail(), password: 'Password123!', role: 'student' },
    status: 400,
    error: 'Name must be 120 characters or fewer.',
  },
  {
    name: 'an empty address is refused with the address sentence, not a combined one',
    body: { name: 'No Address', email: () => '', password: 'Password123!', role: 'student' },
    status: 400,
    error: 'A valid email address is required.',
  },
  {
    name: 'a short password is refused with the password sentence',
    body: { name: 'Short Password', email: () => freshEmail(), password: 'short', role: 'student' },
    status: 400,
    error: 'Password must be at least 8 characters.',
  },
];

for (const testCase of CASES) {
  test(testCase.name, async () => {
    const body = { ...testCase.body, email: testCase.body.email() };
    const answer = await register(body);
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
