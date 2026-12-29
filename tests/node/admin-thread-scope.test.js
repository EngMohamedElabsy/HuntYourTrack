'use strict';
/* Who may read a conversation.
 *
 * The rule: the two people on the thread, and an administrator only when the thread is the subject
 * of a report they are handling - which is what moderate_reports is for. It used to be
 * `req.user.role !== 'admin'`, which let any administrator seat, including one holding only
 * view_numbers, read any conversation by walking thread ids.
 *
 * The lookup that answers "is this thread reported" needs a database, so the decision takes that
 * answer as an argument and this file tests the decision itself. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const access = require('../../backend/lib/thread-access');

const THREAD = { id: 'thread-1', participant_a: 11, participant_b: 22 };
const student = { id: 11, role: 'student', scopes: [] };
const other = { id: 33, role: 'student', scopes: [] };
const subAdminNoScope = { id: 44, role: 'admin', scopes: ['view_numbers'] };
const moderator = { id: 55, role: 'admin', scopes: ['moderate_reports'] };

test('the two people on the thread read it, and nobody needs a report for that', () => {
  assert.strictEqual(access.mayReadThread({ user: student, thread: THREAD, reported: false }), true);
  assert.strictEqual(access.mayReadThread({ user: { id: 22, scopes: [] }, thread: THREAD, reported: false }), true);
});

test('an account that is not on the thread and holds no scope cannot read it', () => {
  assert.strictEqual(access.mayReadThread({ user: other, thread: THREAD, reported: false }), false);
  assert.strictEqual(access.mayReadThread({ user: other, thread: THREAD, reported: true }), false,
    'a report does not open a conversation to a student who is not on it');
});

test('an administrator without moderate_reports cannot read it, reported or not', () => {
  assert.strictEqual(access.mayReadThread({ user: subAdminNoScope, thread: THREAD, reported: false }), false);
  assert.strictEqual(access.mayReadThread({ user: subAdminNoScope, thread: THREAD, reported: true }), false,
    'a role is not a permission: view_numbers does not open a conversation');
});

test('an administrator with moderate_reports reads it only while it is reported', () => {
  assert.strictEqual(access.mayReadThread({ user: moderator, thread: THREAD, reported: true }), true);
  assert.strictEqual(access.mayReadThread({ user: moderator, thread: THREAD, reported: false }), false,
    'a scope is not a licence to read every conversation in the product');
});

test('a thread the product routed to admin is readable by the seat that answers admin', () => {
  const routed = { ...THREAD, participant_b: null, routed_to: 'admin' };
  assert.strictEqual(access.mayReadThread({ user: moderator, thread: routed, reported: false }), true,
    'a student writing to admin opened a support thread; the seat that answers it reads it');
  assert.strictEqual(access.mayReadThread({ user: subAdminNoScope, thread: routed, reported: false }), false,
    'routing a thread to admin does not hand it to every administrator seat');
});

test('a thread routed nowhere, or to another queue, stays closed without a report', () => {
  const privateThread = { ...THREAD, routed_to: null };
  const employerQueue = { ...THREAD, participant_b: null, routed_to: 'employer' };
  assert.strictEqual(access.mayReadThread({ user: moderator, thread: privateThread, reported: false }), false,
    'a scope is not a licence to read every conversation in the product');
  assert.strictEqual(access.mayReadThread({ user: moderator, thread: employerQueue, reported: false }), false,
    'only the queue this scope serves opens a thread to it');
  assert.strictEqual(access.mayReadThread({ user: moderator, thread: employerQueue, reported: true }), true,
    'a reported thread is still readable by the seat that handles reports');
});

test('a missing scopes list is refused rather than assumed', () => {
  assert.strictEqual(access.hasModerationScope({ id: 66, role: 'admin' }), false);
  assert.strictEqual(access.mayReadThread({ user: { id: 66, role: 'admin' }, thread: THREAD, reported: true }), false);
});

test('both conversation routes ask the rule, and neither keeps a role bypass', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', '..', 'backend', 'routes', 'messages.api.routes.js'), 'utf8');
  assert.doesNotMatch(source, /req\.user\.role !== 'admin'/, 'a role bypass on a conversation is the bug this file exists for');
  const calls = (source.match(/access\.mayReadThread\(/g) || []).length;
  assert.ok(calls >= 4, `every route that opens a thread asks the rule (found ${calls} calls, expected at least 4)`);
});

test('the report lookup asks for the states an administrator is still handling', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', '..', 'backend', 'lib', 'thread-access.js'), 'utf8');
  assert.match(source, /REPORTED_STATES = \['open', 'triaged'\]/);
  assert.match(source, /r\.entity_type = 'message'/);
  assert.match(source, /m\.thread_id = \?/);
});
