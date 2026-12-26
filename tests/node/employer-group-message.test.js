/* The employer's group message, at the one part that decides who receives it.
 *
 * The send itself is frontend/js/messages.js:startWith once per recipient - the same call the
 * per-applicant Message button makes - so what is worth pinning here is the recipient list: which
 * applicants are in a posting's group, which are not, and why. Getting that wrong sends a real
 * message to a real student, and there is no undo.
 */
const test = require('node:test');
const assert = require('node:assert');

/* The module is a browser IIFE that hangs its one public name off window. It touches no DOM when
   it loads, so a bare object is enough to require it. */
global.window = {};
require('../../frontend/js/employer-group-message.js');
const group = global.window.HYT_EMPLOYER_GROUP;

const row = (id, postingId, status, email) => ({
  id: id,
  name: 'Student ' + id,
  email: email === undefined ? 'student' + id + '@example.com' : email,
  status: status || 'submitted',
  postingId: postingId,
  postingTitle: 'Posting ' + postingId,
});

test('applicants are grouped by the course they applied to', () => {
  const out = group._groupsFrom([
    row(1, 'post-a'),
    row(2, 'post-a'),
    row(3, 'post-b'),
  ], ['post-a', 'post-b']);
  assert.equal(out.groups.length, 2);
  const a = out.groups.find((g) => g.id === 'post-a');
  const b = out.groups.find((g) => g.id === 'post-b');
  assert.equal(a.rows.length, 2);
  assert.equal(b.rows.length, 1);
  assert.equal(a.title, 'Posting post-a');
  // the posting with more recipients is offered first
  assert.equal(out.groups[0].id, 'post-a');
});

test('a student who withdrew is not in the group', () => {
  const out = group._groupsFrom([
    row(1, 'post-a', 'submitted'),
    row(2, 'post-a', 'withdrawn'),
  ], ['post-a']);
  assert.equal(out.groups.length, 1);
  assert.deepEqual(out.groups[0].rows.map((r) => r.id), [1]);
});

test('an applicant with no address on file is counted, not silently dropped', () => {
  const out = group._groupsFrom([
    row(1, 'post-a'),
    row(2, 'post-a', 'submitted', null),
  ], ['post-a']);
  assert.equal(out.groups[0].rows.length, 1);
  assert.equal(out.noAddress, 1);
});

test('a posting nobody applied to is not offered', () => {
  const out = group._groupsFrom([row(1, 'post-a')], ['post-a']);
  assert.deepEqual(out.groups.map((g) => g.id), ['post-a']);
  assert.equal(group._groupsFrom([], []).groups.length, 0);
});

/* The rule he drew: no message to everyone, and a group is a course. An internship's applicants
   are candidates for a seat, not a cohort, so they are not a group however many there are. */
test('a posting that is not a course is never a group', () => {
  const out = group._groupsFrom([
    row(1, 'post-internship'),
    row(2, 'post-internship'),
    row(3, 'post-internship'),
    row(4, 'post-course'),
  ], ['post-course']);
  assert.deepEqual(out.groups.map((g) => g.id), ['post-course']);
  assert.equal(out.groups[0].rows.length, 1);
});

test('one send carries at most fifty recipients', () => {
  assert.equal(group.MAX, 50);
});

test('the module exposes the one entry point the page calls', () => {
  assert.equal(typeof group.mount, 'function');
});
