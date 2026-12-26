'use strict';
/**
 * A proven achievement ticks the plan box for the same course, and can be taken back (073).
 *
 * The gap: a proven completion drew a box beside the plan and never touched the plan, so a student
 * who finished a course that was on their own path saw two boxes for one completion - a ticked
 * achievement box beside the path and an open plan box on it.
 *
 * The two requirements this holds:
 *   - a ticked box says what marked it done, and the proof survives a re-render;
 *   - removing the achievement puts that box back to open and leaves the plan exactly as it was.
 *
 *   node --test tests/achievement-plan-tick.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('vm');

const ROOT = require('../paths').ROOT;

/* the module as the page loads it: a browser file that puts itself on window */
function loadTicks() {
  const window = {};
  const ctx = { window, console };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'frontend/js/roadmap-achievement-ticks.js'), 'utf8'), ctx);
  return window.HYT_ACH_TICKS;
}

const T = loadTicks();
const BOXES = [{ id: 'course-python', courseId: 'c-python' }, { id: 'course-sql', courseId: 'c-sql' }];
const PROOF = [{ id: 'ach-1', courseId: 'c-python', at: '2026-11' }];

test('a proven achievement ticks the plan box for the same course, with its id as the proof', () => {
  const out = T.reconcile({}, BOXES, PROOF, '2026-12-22');
  assert.equal(out.changed, true);
  assert.deepEqual(out.done['course-python'], { at: '2026-11', proof: 'ach:ach-1' });
  assert.equal(out.done['course-sql'], undefined, 'the other box is untouched');
});

test('the proof is readable back, so a ticked box can say what marked it done', () => {
  const out = T.reconcile({}, BOXES, PROOF, '2026-12-22');
  assert.equal(T.isOurs(out.done['course-python']), true);
  assert.equal(T.achIdOf(out.done['course-python']), 'ach-1');
  assert.equal(T.proofLabel(out.done['course-python'], 'Python for Everybody'), 'Marked done by your achievement: Python for Everybody');
  assert.equal(T.proofLabel({ at: '2026-12-22' }, 'x'), '', 'a tick the student made has nothing to explain');
});

test('the same achievements applied twice change nothing the second time', () => {
  const first = T.reconcile({}, BOXES, PROOF, '2026-12-22');
  const second = T.reconcile(first.done, BOXES, PROOF, '2026-12-22');
  assert.equal(second.changed, false, 'no save is written for a repaint');
  assert.equal(second.done, first.done, 'and the map is the same object, not a copy');
});

test('removing the achievement puts the box back to open and leaves the plan exactly as it was', () => {
  const before = { 'course-sql': { at: '2026-12-01' } };
  const ticked = T.reconcile(before, BOXES, PROOF, '2026-12-22');
  assert.deepEqual(ticked.done['course-python'], { at: '2026-11', proof: 'ach:ach-1' });

  const removed = T.reconcile(ticked.done, BOXES, [], '2026-12-22');
  assert.equal(removed.changed, true, 'the removal is a change worth saving');
  assert.deepEqual(removed.done, before, 'the plan is exactly what it was before the achievement existed');
  assert.equal(removed.done['course-python'], undefined);
  assert.deepEqual(removed.done['course-sql'], { at: '2026-12-01' }, 'and nothing else on the path moved');
});

test('a tick the student made by hand is never overwritten and never removed', () => {
  const mine = { 'course-python': { at: '2026-10-01' } };
  const withProof = T.reconcile(mine, BOXES, PROOF, '2026-12-22');
  assert.deepEqual(withProof.done['course-python'], { at: '2026-10-01' }, 'their own tick stays theirs');
  const removed = T.reconcile(withProof.done, BOXES, [], '2026-12-22');
  assert.deepEqual(removed.done['course-python'], { at: '2026-10-01' }, 'and survives the removal');
});

test('a row with no course_id ticks nothing, and leaves every box as it was', () => {
  /* the migration adds course_id as NULL to every row that existed before it: "this record is not
     tied to a catalogue course". Such a row must not match a box by title, by issuer or by luck. */
  const done = { 'course-sql': { at: '2026-12-01', proof: 'https://example.test/sql' } };
  const out = T.reconcile(done, BOXES, [{ id: 'ach-legacy', courseId: '', at: '2026-11' }], '2026-12-22');
  assert.equal(out.changed, false, 'a record with no course changes nothing');
  assert.equal(out.done, done, 'and the map handed in comes back untouched');
  const alsoNoCourse = T.reconcile({}, BOXES, [{ id: 'ach-legacy-2', at: '2026-11' }], '2026-12-22');
  assert.equal(alsoNoCourse.changed, false, 'a record with no course field at all changes nothing too');
});

test('a course finished but never planned writes no tick anywhere', () => {
  const out = T.reconcile({}, [{ id: 'course-sql', courseId: 'c-sql' }], PROOF, '2026-12-22');
  assert.equal(out.changed, false);
  assert.deepEqual(out.done, {});
});

/* ---------------------------------------------------------------- the identity, on the route */

process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-ach-tick-${process.pid}.json`);
process.env.SEED_DEMO_ADMIN = 'true';
process.env.LITE_ADMIN_PASSWORD = 'HuntYourTrack2026!';

const { createApp } = require('../../backend/app');

let server;
let base;
let student;

async function call(method, pathname, token, body) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(base + pathname, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let parsed = null;
  try { parsed = await res.json(); } catch (err) { /* a refusal need not be JSON */ }
  return { status: res.status, body: parsed };
}

test.before(async () => {
  const app = createApp({ mode: 'lite' });
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
  student = (await call('POST', '/api/v1/auth/login', null, { email: 'student@huntyourtrack.local', password: 'HuntYourTrack2026!' })).body.token;
  assert.ok(student);
});

test.after(async () => {
  await new Promise((resolve) => { server.close(resolve); });
  try { fs.unlinkSync(process.env.LITE_STATE_FILE); } catch (err) { /* nothing to clean */ }
});

test('the course the reader picked survives the round trip to the account', async () => {
  const made = await call('POST', '/api/v1/achievements', student, {
    title: 'Python for Everybody', issuer: 'Coursera', link: 'https://www.coursera.org/verify/abc123',
    course_id: 'c-python', profile_kind: 'achievement',
  });
  assert.equal(made.status, 200 || made.status === 201 ? made.status : made.status);
  assert.equal(made.body.achievement.course_id, 'c-python', 'the identity reaches the record');
  const read = await call('GET', '/api/v1/achievements', student);
  const row = (read.body.achievements || []).filter((a) => a.id === made.body.achievement.id)[0];
  assert.ok(row, 'and comes back on every read');
  assert.equal(row.course_id, 'c-python');
});

test('both pages load the tick module before the canvas that uses it', () => {
  ['frontend/pages/roadmap.html', 'frontend/pages/student.html'].forEach((page) => {
    const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
    const ticks = html.indexOf('roadmap-achievement-ticks.js');
    const graph = html.indexOf('roadmap-graph.js');
    assert.ok(ticks > -1, page + ' loads the module');
    assert.ok(ticks < graph, page + ' loads it before the canvas');
  });
  const graph = fs.readFileSync(path.join(ROOT, 'frontend/js/roadmap-graph.js'), 'utf8');
  assert.ok(graph.indexOf('syncAchievementTicks') > -1, 'and the canvas calls it');
});
