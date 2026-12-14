'use strict';
/* What decides a recommendation: the account's own track and skills, inside the faculty it says it
 * is in.
 *
 * The defect this holds shut, in the owner's words: "the recommendations are wrong: on an account
 * that is not engineering, they are engineering items". Measured on the shipped catalogue before
 * this file existed, a business account whose profile listed Python, Excel and Communication
 * qualified four engineering tracks - software-engineering, data-science, cloud-devops and
 * ai-deeplearning - on two distinct skills each, and page 1 of My Courses came out
 * "Architecting for Performance, Security, and Operations" and "Build End-to-End RPA Solutions with
 * UiPath". The faculty on the account only ever added half a signal and excluded nothing.
 *
 * Two rules now, and each has a test here:
 *   - a track the student's skills reach stays only when a row that taught those skills is filed
 *     under the student's own faculty (or when the account names no faculty, so there is nothing
 *     to gate against);
 *   - the track the account itself carries - written by the wizard, an enrolment or a CV check -
 *     is read, and it decides the list on its own. It was never read before: the matcher saw only
 *     the browser profile, so a student whose CV named their track and their skills was scored as
 *     an empty account.
 *
 * The catalogue is the real shipped file, because the defect was a property of the real tracks and
 * their real rows: a fixture with four invented courses cannot show that Python and Excel put a
 * business student into software engineering.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const COURSES = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/data/courses-catalog.json'), 'utf8'));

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
  };
  window.window = window;
  window.self = window;
  return { window, document };
}

/* `session` is the account as GET /auth/me answers it: the faculty column, careerTrack and
 * careerTrackSource, and the onboarding block (the wizard's path, track and skills). `profile` is
 * what the student typed into the For you form, which is a different thing from the account. */
function mount(session, profile) {
  const page = fakeDom();
  const storage = { 'hyt.profile.student-1': JSON.stringify(profile || { targetRole: '', skills: [] }) };
  page.window.localStorage = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null),
    setItem: (k, v) => { storage[k] = String(v); },
    removeItem: (k) => { delete storage[k]; },
  };
  page.window.HYT_SESSION = Object.assign({ id: 'student-1', email: 'student@example.test', role: 'student' }, session);
  page.window.HYT_CATALOG = {
    syncCatalog: () => Promise.resolve(COURSES),
    getAllCourses: () => COURSES,
    getAllOpportunities: () => [],
    catalogueLoaded: () => true,
    getCourseById: (id) => COURSES.find((c) => String(c.id) === String(id)) || null,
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
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'frontend/js/labels.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'frontend/js/for-you.js'), 'utf8'), ctx);
  return page.window.HYT_FOR_YOU;
}

async function ready(F) {
  for (let i = 0; i < 200; i++) {
    const ctx = F.contextFor({});
    if (Object.keys(ctx.targetTracks).length || Object.keys(ctx.targetFaculties).length) return ctx;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('the matcher never read its catalogue');
}

const COURSE_IDS = new Set(COURSES.map((c) => String(c.id)));

test('a business account whose skills reach engineering tracks does not get an engineering list', async () => {
  /* The account holds the three skills and names its faculty. Nothing is typed into the form: this
     is the student whose evidence lives on the account, which is the case the owner reported. */
  const F = mount({ faculty: 'business', onboarding: { path: 'beginner', careerTrack: '', skills: ['Python', 'Excel', 'Communication'] } });
  const ctx = await ready(F);

  assert.ok(!('software-engineering' in ctx.targetTracks), 'Python and Excel do not make software engineering the student\'s track');
  assert.ok(!('data-science' in ctx.targetTracks), 'nor data science');
  assert.ok(!('cloud-devops' in ctx.targetTracks), 'nor cloud devops');
  assert.ok(!('ai-deeplearning' in ctx.targetTracks), 'nor AI and deep learning');

  const list = F.scoreList(COURSES, 'course', ctx).slice(0, 12);
  assert.ok(list.length > 0, 'the account still gets a list: the fix is not a refusal to recommend');
  const away = Array.from(list, (m) => m.record)
    .filter((r) => COURSE_IDS.has(String(r.id)) && String(r.faculty || '').toLowerCase() !== 'business')
    .map((r) => r.title);
  assert.deepStrictEqual(away, [], 'no card in the first twelve is filed outside the faculty the account is in');
});

test('the account\'s own skills reach the scorer, with nothing typed into the form', async () => {
  const F = mount({ faculty: 'business', onboarding: { path: 'beginner', careerTrack: '', skills: ['Python', 'Excel', 'Communication'] } });
  const ctx = await ready(F);
  assert.strictEqual(ctx.skillCount, 3, 'the three skills the account carries are the three the matcher scores with');
  assert.strictEqual(ctx.silent, false, 'an account with skills on it is not a silent profile');
  assert.strictEqual(ctx.empty, false, 'and it is not empty either');
});

test('the track the account carries decides the list, and the card says so', async () => {
  const F = mount({ faculty: 'business', careerTrack: 'digital-marketing', careerTrackSource: 'cv' });
  const ctx = await ready(F);
  assert.strictEqual(ctx.targetTracks['digital-marketing'], 'account', 'the account\'s own track is a track the matcher points at');

  const list = F.scoreList(COURSES, 'course', ctx).slice(0, 6);
  assert.ok(list.length > 0, 'a track on the account fills the tab');
  list.forEach((m, i) => {
    assert.strictEqual(String(m.record.track || '').toLowerCase(), 'digital-marketing', 'card ' + i + ' is in the track on the account');
    assert.strictEqual(m.label, 'in your track', 'card ' + i + ' names the record it was picked from');
  });
  assert.match(list[0].recReason || '', /the track on your account/, 'the reason names the account\'s track, not a profile that was never filled in');
});

test('an account with no faculty keeps the tracks its skills point at', async () => {
  /* The gate is not a blanket refusal: with no faculty on the account there is nothing to gate
     against, so the skills still decide. This is the case the older tests cover with no faculty
     set at all, and it has to keep working. */
  const F = mount({ onboarding: { path: 'beginner', careerTrack: '', skills: ['Python', 'SQL', 'Excel'] } });
  const ctx = await ready(F);
  assert.ok(Object.keys(ctx.targetTracks).length > 0, 'the skills still put the student somewhere');
  const list = F.scoreList(COURSES, 'course', ctx);
  assert.ok(list.length > 0, 'and the tab is not empty');
});
