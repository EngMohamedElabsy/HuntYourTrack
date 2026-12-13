'use strict';
/* Drives the real frontend/js/for-you.js matcher over the real shipped catalogue.
 * Usage: node harness/fy.js '<json profile>' [faculty] [savedTrack1,savedTrack2]
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'frontend', 'data');

function loadCourses() {
  const dir = path.join(DATA, 'course-shards');
  const out = [];
  fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().forEach((f) => {
    const shard = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    Object.keys(shard).forEach((k) => out.push(shard[k]));
  });
  return out;
}

const courses = loadCourses();
const opps = JSON.parse(fs.readFileSync(path.join(DATA, 'opportunities.json'), 'utf8'));
const jobsFile = JSON.parse(fs.readFileSync(path.join(DATA, 'jobs-live.json'), 'utf8'));
const skillCourses = JSON.parse(fs.readFileSync(path.join(DATA, 'skill-courses.json'), 'utf8'));

const profileArg = JSON.parse(process.argv[2] || '{}');
const faculty = process.argv[3] || '';
const savedTracks = (process.argv[4] || '').split(',').filter(Boolean);

const store = {};
const document = {
  readyState: 'complete',
  documentElement: { style: {}, className: '', setAttribute() {}, getAttribute() { return null; } },
  body: { getAttribute() { return null; }, appendChild() {} },
  addEventListener() {}, removeEventListener() {},
  getElementById() { return null; },
  querySelector() { return null; },
  querySelectorAll() { return []; },
  createElement() { return { style: {}, setAttribute() {}, appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {} } }; },
  head: { appendChild() {} },
};
const win = {
  document,
  location: { pathname: '/pages/student.html', hash: '', search: '', href: 'http://x/pages/student.html' },
  localStorage: {
    _d: Object.assign({}, store, { 'hyt.profile.student-x': JSON.stringify(Object.assign({ v: 1, skills: [], remoteOk: true }, profileArg)) }),
    getItem(k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
    setItem(k, v) { this._d[k] = String(v); },
    removeItem(k) { delete this._d[k]; },
  },
  addEventListener() {}, removeEventListener() {},
  setTimeout, clearTimeout, setInterval, clearInterval,
  requestAnimationFrame() { return 1; }, cancelAnimationFrame() {},
  console,
  fetch: (url) => {
    const clean = String(url).replace(/^\.\.\//, '').replace(/^\.\//, '');
    const p = path.join(ROOT, clean.replace(/^.*?(data\/)/, 'frontend/$1'));
    try {
      const body = fs.readFileSync(p, 'utf8');
      return Promise.resolve({ ok: true, json: () => Promise.resolve(JSON.parse(body)) });
    } catch (e) { return Promise.resolve({ ok: false, json: () => Promise.resolve(null) }); }
  },
  HYT_API: { getSession: () => ({ id: 'student-x', email: 'student-x@example.com', role: 'student' }) },
  HYT_CATALOG: {
    syncCatalog: () => Promise.resolve(),
    getAllCourses: () => courses,
    getAllOpportunities: () => opps,
    usableJob: (j) => j && typeof j.apply_url === 'string' && /^https?:\/\//i.test(j.apply_url) && !j.stale,
    jobIdentity: (j) => String(j.id || j.apply_url),
    getFavorites: () => ({ courses: [], opportunities: [] }),
  },
};
win.window = win;
win.self = win;
win.globalThis = win;

const ctx = { window: win, document, console, setTimeout, clearTimeout, setInterval, clearInterval, Promise, fetch: win.fetch, getComputedStyle: () => ({ getPropertyValue: () => '' }), localStorage: win.localStorage, navigator: { userAgent: 'node' } };
ctx.globalThis = ctx;
vm.createContext(ctx);
try {
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'frontend/js/labels.js'), 'utf8'), ctx);
} catch (e) { console.error('LABELS ERROR', e && e.message); }
try {
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'frontend/js/for-you.js'), 'utf8'), ctx);
} catch (e) {
  console.error('LOAD ERROR', e && e.message);
}

const F = win.HYT_FOR_YOU;
if (!F) { console.error('HYT_FOR_YOU missing'); process.exit(1); }

function tally(list, keyFn) {
  const t = {};
  list.forEach((x) => { const k = keyFn(x); t[k] = (t[k] || 0) + 1; });
  return t;
}

setTimeout(() => {
  const c = F.contextFor({ faculty, tracks: savedTracks });
  const out = {
    profile: { targetRole: profileArg.targetRole || '', skills: profileArg.skills || [] },
    accountFaculty: faculty || '(none)',
    targetTracks: c.targetTracks,
    targetFaculties: c.targetFaculties,
    counts: { courses: courses.length, opps: opps.length },
  };
  const courseScores = courses.filter((r) => r && !r.compact).map((r) => F.scoreRecord(r, 'course', c));
  const recCourses = courseScores.filter((s) => s.recommended);
  const fitCourses = courseScores.filter((s) => s.fits);
  out.courseTotals = { fits: fitCourses.length, recommended: recCourses.length };
  out.recommendedCoursesByFaculty = tally(recCourses, (s) => s.record.faculty || '(none)');
  out.recommendedCoursesByTrack = tally(recCourses, (s) => s.record.track || '(none)');
  const fitsSorted = fitCourses.slice().sort((a, b) => (b.sortKey - a.sortKey) || (b.coherence - a.coherence) || (b.rarity - a.rarity) || String(a.record.title || '').localeCompare(String(b.record.title || '')));
  out.fitsByFaculty = tally(fitCourses, (s) => s.record.faculty || '(none)');
  out.sampleFits = fitsSorted.slice(0, 12).map((s) => ({ faculty: s.record.faculty, track: s.record.track, title: String(s.record.title || '').slice(0, 60), label: s.label, why: s.reasons.join(' | ').slice(0, 100) }));
  out.sampleCourses = recCourses.sort((a, b) => b.sortKey - a.sortKey).slice(0, 12).map((s) => ({
    title: String(s.record.title || '').slice(0, 70), faculty: s.record.faculty, track: s.record.track,
    pct: s.pct, label: s.label, why: s.recReason || s.reasons.join(' | '),
  }));

  const oppScores = opps.map((r) => F.scoreRecord(r, 'internship', c));
  const recOpps = oppScores.filter((s) => s.recommended);
  out.internshipTotals = { fits: oppScores.filter((s) => s.fits).length, recommended: recOpps.length };
  out.recommendedInternshipsByFaculty = tally(recOpps, (s) => s.record.faculty || s.record.facultyTrack || s.record.discipline || '(none)');
  out.sampleInternships = recOpps.sort((a, b) => b.sortKey - a.sortKey).slice(0, 10).map((s) => ({
    title: String(s.record.title || s.record.titleEn || '').slice(0, 70),
    faculty: s.record.faculty || s.record.facultyTrack || s.record.discipline || '',
    pct: s.pct, label: s.label, why: s.recReason || s.reasons.join(' | '),
  }));

  const rawJobs = (jobsFile && Array.isArray(jobsFile.jobs)) ? jobsFile.jobs : (Array.isArray(jobsFile) ? jobsFile : []);
  const jobs = rawJobs.filter(win.HYT_CATALOG.usableJob);
  const jobScores = jobs.map((r) => F.scoreRecord(r, 'job', c));
  const recJobs = jobScores.filter((s) => s.recommended);
  out.jobsTotal = jobs.length;
  out.recommendedJobs = recJobs.length;
  out.recommendedJobsByFaculty = tally(recJobs, (s) => s.record.discipline || s.record.faculty || '(none)');
  out.sampleJobs = recJobs.sort((a, b) => b.sortKey - a.sortKey).slice(0, 10).map((s) => ({
    title: String(s.record.title || s.record.titleEn || '').slice(0, 70),
    discipline: s.record.discipline || '', pct: s.pct, why: s.recReason || s.reasons.join(' | '),
  }));

  console.log(JSON.stringify(out, null, 1));
}, 2500);
