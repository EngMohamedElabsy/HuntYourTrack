'use strict';
/* Relevance: what a shared skill is allowed to prove, and how two equal cards are ordered.
 *
 * Three rules, each with the measurement that put it there:
 *   - a track qualifies on how many of the student's skills it teaches, not on how many of its rows
 *     mention one of them (Excel put an accountant into software-engineering and cloud-devops);
 *   - one shared skill is not a fit outside the student's own faculty and tracks (Selenium WebDriver
 *     at 78% for a profile of Excel, Accounting and QuickBooks);
 *   - the tie between two equally fit cards is settled by the rarity of the matched skill, not by
 *     the title, which is not evidence of anything.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

/* software-engineering: twelve rows that mention Excel and nothing else.
   business: four rows that teach Excel and Accounting together. */
const COURSES = [];
for (let i = 0; i < 12; i++) {
  COURSES.push({ id: 'se' + i, title: 'Selenium part ' + i, track: 'software-engineering', faculty: 'computers-ai', skills: ['Excel'] });
}
for (let i = 0; i < 4; i++) {
  COURSES.push({ id: 'bu' + i, title: 'Bookkeeping part ' + i, track: 'business', faculty: 'business', skills: ['Excel', 'Accounting'] });
}
/* outside the faculty and outside every track: one shared skill, and two. */
COURSES.push({ id: 'out1', title: 'Spreadsheet Basics', track: '', faculty: 'engineering', skills: ['Excel'] });
COURSES.push({ id: 'out2', title: 'Ledger Practice', track: '', faculty: 'engineering', skills: ['Excel', 'Accounting'] });
/* the rarity pair: same fit, different rarity, the rarer one alphabetically later */
COURSES.push({ id: 'rare', title: 'Zebra Cost Control', track: '', faculty: 'engineering', skills: ['Excel', 'Ledger Auditing'] });
COURSES.push({ id: 'common', title: 'Aardvark Spreadsheets', track: '', faculty: 'engineering', skills: ['Excel', 'Accounting'] });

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
    fetch: () => Promise.resolve({ ok: false, json: () => Promise.resolve(null) }),
    HYT_API: { getSession: () => ({ id: 'student-1', email: 'student@example.test', role: 'student', faculty: 'business' }) },
  };
  window.window = window;
  window.self = window;
  return { window, document };
}

function mount(profile) {
  const page = fakeDom();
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
    getFavorites: () => ({ courses: [], opportunities: [] }),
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

async function ready(F) {
  for (let i = 0; i < 100; i++) {
    const ctx = F.contextFor({});
    if (Object.keys(ctx.targetTracks).length) return ctx;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('the matcher never loaded its catalogue');
}

const byId = (id) => COURSES.find((c) => c.id === id);

test('a track qualifies on the skills it teaches, not on the rows that mention one', async () => {
  const F = mount({ targetRole: '', skills: ['Excel', 'Accounting'] });
  const ctx = await ready(F);
  assert.strictEqual(ctx.targetTracks.business, 'skills', 'the track that teaches both skills qualifies');
  assert.ok(!('software-engineering' in ctx.targetTracks),
    'twelve rows mentioning Excel are not a reason to call software engineering one of the student\'s tracks');
});

test('one shared skill is not a fit outside the student\'s faculty and tracks; two are', async () => {
  const F = mount({ targetRole: '', skills: ['Excel', 'Accounting'] });
  const ctx = await ready(F);
  assert.strictEqual(F.scoreRecord(byId('out1'), 'course', ctx).fits, false,
    'a single shared skill in another faculty is a coincidence');
  assert.strictEqual(F.scoreRecord(byId('out2'), 'course', ctx).fits, true,
    'two shared skills are a match wherever the course is filed');
});

test('one shared skill inside the account\'s faculty is still a fit', async () => {
  const F = mount({ targetRole: '', skills: ['Excel', 'Accounting'] });
  const ctx = await ready(F);
  const inFaculty = F.scoreRecord({ id: 'b1', title: 'Excel for Managers', track: '', faculty: 'business', skills: ['Excel'] }, 'course', ctx);
  assert.strictEqual(inFaculty.fits, true, 'the student is in this faculty, so one skill is enough to list it');
  assert.match(inFaculty.reasons.join(' '), /the faculty on your account/);
});

test('the rarity of the matched skill settles a tie, not the title', async () => {
  const F = mount({ targetRole: '', skills: ['Excel', 'Accounting', 'Ledger Auditing'] });
  const ctx = await ready(F);
  const list = F.scoreList(COURSES, 'course', ctx).filter((m) => m.record.id === 'rare' || m.record.id === 'common');
  /* Array.from, not map: the list comes from the page's own realm, and deepStrictEqual compares
     prototypes, so a vm-realm array would fail against a host one however equal the values are. */
  assert.deepStrictEqual(Array.from(list, (m) => m.record.id), ['rare', 'common'],
    'the card whose match is a skill 2 rows carry comes first, even though its title sorts last');
});
