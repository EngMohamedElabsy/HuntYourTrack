'use strict';
/* A faculty is evidence about the student, never a guess read off a track.
 *
 * The matcher used to build track -> faculty by assigning once per catalogue row, so whichever row
 * was read last decided the faculty of a whole track: 7 of the 31 shipped tracks were filed under a
 * faculty most of their rows are not in, and a graphic designer who saved one design course was
 * told "Steam Turbine Thermodynamics" was in Engineering, "the faculty your saved courses are in".
 * These tests hold the two halves of the fix:
 *   - a track whose rows are mostly elsewhere never puts that faculty in the context, and
 *   - the two facts that may put a faculty there (the account's own, a saved course's) still do,
 *     and the sentence a card prints names the one that was used.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const COURSES = [
  { id: 'd1', title: 'Typography Foundations', track: 'design', faculty: 'design', skills: [] },
  { id: 'd2', title: 'Colour Theory', track: 'design', faculty: 'design', skills: [] },
  { id: 'd3', title: 'Poster Layout', track: 'design', faculty: 'design', skills: [] },
  /* the stray row: the last row of this track in the export, and the one the old map believed */
  { id: 'd4', title: 'Design of Machine Elements', track: 'design', faculty: 'engineering', skills: [] },
  { id: 'e1', title: 'Steam Turbine Thermodynamics', track: 'engineering', faculty: 'engineering', skills: [] },
  { id: 'e2', title: 'Structural Analysis', track: '', faculty: 'engineering', skills: [] },
  { id: 'd5', title: 'Vector Illustration', track: '', faculty: 'design', skills: [] }
];

function fakeDom() {
  const document = {
    readyState: 'complete',
    documentElement: { style: {}, className: '', setAttribute() {}, getAttribute() { return null; } },
    body: { getAttribute() { return null; }, appendChild() {} },
    addEventListener() {}, removeEventListener() {},
    getElementById() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    createElement() { return { style: {}, setAttribute() {}, appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {} } }; },
  };
  const window = {
    document,
    location: { pathname: '/pages/student.html', hash: '', search: '', href: 'http://example.test/pages/student.html' },
    addEventListener() {}, removeEventListener() {},
    setTimeout, clearTimeout, setInterval, clearInterval,
    requestAnimationFrame() { return 1; }, cancelAnimationFrame() {},
    console,
    /* No data files: this test is about the faculty signals, not the catalogue files. */
    fetch: () => Promise.resolve({ ok: false, json: () => Promise.resolve(null) }),
    HYT_API: { getSession: () => ({ id: 'student-1', email: 'student@example.test', role: 'student', faculty: 'design' }) },
  };
  window.window = window;
  window.self = window;
  return { window, document };
}

function mount(profile, favorites, faculty) {
  const page = fakeDom();
  const onAccount = faculty === undefined ? 'design' : faculty;
  page.window.HYT_API.getSession = () => ({ id: 'student-1', email: 'student@example.test', role: 'student', faculty: onAccount });
  /* the profile is keyed by the account id the session answers with (js/for-you.js profileKey) */
  const storage = { 'hyt.profile.student-1': JSON.stringify(profile) };
  page.window.localStorage = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null),
    setItem: (k, v) => { storage[k] = String(v); },
    removeItem: (k) => { delete storage[k]; },
  };
  page.window.HYT_CATALOG = {
    syncCatalog: () => Promise.resolve(),
    getAllCourses: () => COURSES,
    getAllOpportunities: () => [],
    getCourseById: (id) => COURSES.find((c) => c.id === id) || null,
    getFavorites: () => favorites,
    usableJob: () => false,
    jobIdentity: (j) => String(j && j.id),
  };
  const ctx = {
    window: page.window, document: page.document, console, setTimeout, clearTimeout,
    setInterval, clearInterval, Promise, fetch: page.window.fetch, localStorage: page.window.localStorage,
    navigator: { userAgent: 'node' }, getComputedStyle: () => ({ getPropertyValue: () => '' }),
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '../frontend/js/labels.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '../frontend/js/for-you.js'), 'utf8'), ctx);
  return page.window.HYT_FOR_YOU;
}

/* loadData() fills the catalogue the matcher reads on the next few microtasks; the role step that
   turns "Graphic Design" into a track is the observable sign that it has. */
async function ready(F) {
  for (let i = 0; i < 100; i++) {
    const ctx = F.contextFor({});
    if (Object.keys(ctx.targetTracks).length) return ctx;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('the matcher never loaded its catalogue');
}

const byId = (id) => COURSES.find((c) => c.id === id);

test('a track whose last row is in another faculty does not put that faculty in the context', async () => {
  const F = mount({ targetRole: 'Graphic Design', skills: [] }, { courses: [], opportunities: [] });
  const ctx = await ready(F);
  assert.deepStrictEqual(Object.keys(ctx.targetFaculties).sort(), ['design'],
    'the only faculty in the context is the one on the account');
  assert.ok(!('engineering' in ctx.targetFaculties),
    'engineering was reachable only through the last design row, and is not evidence about this student');
});

test('an engineering course is not a match for a design student, and says nothing about engineering', async () => {
  const F = mount({ targetRole: 'Graphic Design', skills: [] }, { courses: [], opportunities: [] });
  const ctx = await ready(F);
  const eng = F.scoreRecord(byId('e1'), 'course', ctx);
  assert.strictEqual(eng.trackSignal, 0, 'a track that is not the student\'s carries no faculty credit');
  assert.strictEqual(eng.recommended, false);
  assert.ok(!eng.reasons.join(' ').match(/engineering/i), 'no sentence claims engineering is the student\'s: ' + eng.reasons.join(' | '));
});

test('a course filed under the account\'s faculty says so, in those words', async () => {
  const F = mount({ targetRole: 'Graphic Design', skills: [] }, { courses: [], opportunities: [] });
  const ctx = await ready(F);
  const own = F.scoreRecord(byId('d5'), 'course', ctx);
  assert.strictEqual(own.trackSignal, 0.5);
  assert.match(own.reasons.join(' '), /the faculty on your account/);
});

test('a saved course puts its own track and faculty in the context, and the card names them', async () => {
  const F = mount({ targetRole: '', skills: [] }, { courses: ['d1'], opportunities: [] }, '');
  const ctx = await ready(F);
  assert.strictEqual(ctx.targetTracks.design, 'saved');
  assert.strictEqual(ctx.targetFaculties.design, 'saved');
  const saved = F.scoreRecord(byId('d2'), 'course', ctx);
  assert.strictEqual(saved.trackSignal, 1);
  assert.match(saved.reasons.join(' '), /the track of courses you saved/);
  assert.strictEqual(F.scoreRecord(byId('e1'), 'course', ctx).trackSignal, 0);
});

/* The gate every surface asks before it scores anything.
 *
 * `ctx.empty` was answered by the profile alone, so a student with a faculty on the account and
 * nothing written in the profile was told by all three For you tabs that nothing could fit yet,
 * while the dashboard panel above them listed that faculty as something the card knew. The
 * account's own records are evidence, so the question is asked after they are read: a profile with
 * nothing in it is empty only when the account holds nothing either. */
async function untilEvidence(F) {
  for (let i = 0; i < 100; i++) {
    const ctx = F.contextFor({});
    if (Object.keys(ctx.targetFaculties).length || Object.keys(ctx.targetTracks).length) return ctx;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('the matcher never loaded its catalogue');
}

test('a faculty on the account is enough to score against, and a blank account is still empty', async () => {
  const withFaculty = mount({ targetRole: '', skills: [] }, { courses: [], opportunities: [] }, 'design');
  const ctx = await untilEvidence(withFaculty);
  assert.strictEqual(ctx.silent, true, 'no role and no skill is the silent profile the faculty path is for');
  assert.strictEqual(ctx.empty, false, 'the faculty is something to pick from, so the tabs may list it');
  const own = withFaculty.scoreRecord(byId('d5'), 'course', ctx);
  assert.strictEqual(own.recommended, true, 'a course in the account faculty is worth listing');
  assert.strictEqual(own.label, 'in your faculty', 'the chip names the evidence, not a percentage against no skills');

  const nothing = mount({ targetRole: '', skills: [] }, { courses: [], opportunities: [] }, '');
  await new Promise((r) => setTimeout(r, 100));
  const blank = nothing.contextFor({});
  assert.strictEqual(blank.empty, true, 'an account with no faculty and no saved course still says nothing can fit');
  assert.strictEqual(blank.silent, true);
});
