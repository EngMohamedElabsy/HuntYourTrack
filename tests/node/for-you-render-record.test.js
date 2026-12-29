'use strict';
/**
 * A rendered For you list carries the profile that produced it (071_for_you_renders.sql).
 *
 * The profile moved onto the account in 062, which made it readable; it did not make a list
 * reproducible. The ranking happens in the browser (scoreList), so the page is the only thing that
 * knows what it drew. This holds the property the record exists for:
 *
 *   the same profile in gives the same list out, and a list drawn under a changed profile is
 *   detectably different rather than silently re-ranked.
 *
 *   node --test tests/for-you-render-record.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('vm');

const ROOT = require('../paths').ROOT;
const { normaliseRender, renderOut, fingerprint, canonicalProfile } = require('../../backend/lib/for-you-render');

const PROFILE = { targetRole: 'Data analyst', skills: ['SQL', 'Excel'], country: 'Egypt', city: 'Cairo', remoteOk: false };
const CHANGED = { targetRole: 'Data analyst', skills: ['SQL', 'Excel', 'Python'], country: 'Egypt', city: 'Cairo', remoteOk: false };

/* ------------------------------------------------------------------ the record */

test('the fingerprint is the profile alone, in one stable order', () => {
  const a = fingerprint(PROFILE);
  const b = fingerprint({ remoteOk: false, city: 'Cairo', country: 'Egypt', skills: ['SQL', 'Excel'], targetRole: 'Data analyst' });
  assert.equal(a, b, 'the same answers hash the same however the object was built');
  assert.equal(a.length, 64);
  assert.notEqual(a, fingerprint(CHANGED), 'one more skill is a different profile');
  assert.deepEqual(canonicalProfile({ targetRole: ' X ', skills: ['SQL'] }), { targetRole: ' X ', skills: ['SQL'], country: '', city: '', remoteOk: true });
});

test('a render keeps its items in the order they were drawn, and refuses an empty one', () => {
  const render = normaliseRender({ tab: 'jobs', profile: PROFILE, items: [{ id: 'j2', score: 3.14159 }, { id: 'j1', score: 2 }] });
  assert.deepEqual(render.items.map((i) => i.id), ['j2', 'j1'], 'the drawn order is the stored order');
  assert.equal(render.items[0].score, 3.142, 'the score is kept to three places');
  assert.equal(render.tab, 'jobs');
  assert.throws(() => normaliseRender({ profile: PROFILE, items: [] }), /at least one item/);
  assert.throws(() => normaliseRender({ profile: {}, items: [{ id: 'x' }] }), /target role, a skill/);
});

test('a stored row replays as the profile and the items it was drawn with', () => {
  const render = normaliseRender({ tab: 'courses', profile: PROFILE, items: [{ id: 'c1' }] });
  const out = renderOut({ id: 'r1', tab: 'courses', profile_json: JSON.stringify(render.profile), profile_fingerprint: render.fingerprint, items_json: JSON.stringify(render.items), created_at: '2026-12-22T09:00:00.000Z' });
  assert.equal(out.id, 'r1');
  assert.equal(out.fingerprint, render.fingerprint);
  assert.deepEqual(out.profile, canonicalProfile(PROFILE));
  assert.deepEqual(out.items, [{ id: 'c1', score: null }]);
  assert.equal(out.createdAt, '2026-12-22T09:00:00.000Z');
});

/* ------------------------------------------------------------------ the route, on lite */

process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-foryou-render-${process.pid}.json`);
process.env.SEED_DEMO_ADMIN = 'true';
process.env.LITE_ADMIN_PASSWORD = 'HuntYourTrack2026!';

const { createApp } = require('../../backend/app');

let server;
let base;
let student;
let other;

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
  const login = async (email) => (await call('POST', '/api/v1/auth/login', null, { email, password: 'HuntYourTrack2026!' })).body.token;
  student = await login('student@huntyourtrack.local');
  other = await login('employer@huntyourtrack.local');
  assert.ok(student && other, 'the suite needs two signed-in accounts');
});

test.after(async () => {
  await new Promise((resolve) => { server.close(resolve); });
  try { fs.unlinkSync(process.env.LITE_STATE_FILE); } catch (err) { /* nothing to clean */ }
});

test('a render is stored with its profile and replays identically', async () => {
  const items = [{ id: 'job-2', score: 4.2 }, { id: 'job-1', score: 3.1 }];
  const made = await call('POST', '/api/v1/profile/for-you/render', student, { tab: 'jobs', profile: PROFILE, items });
  assert.equal(made.status, 201);
  assert.equal(made.body.render.fingerprint, fingerprint(PROFILE));
  assert.equal(made.body.render.itemCount, 2);

  const replay = await call('GET', `/api/v1/profile/for-you/render/${made.body.render.id}`, student);
  assert.equal(replay.status, 200);
  assert.deepEqual(replay.body.render.profile, canonicalProfile(PROFILE));
  assert.deepEqual(replay.body.render.items.map((i) => i.id), ['job-2', 'job-1'], 'the same list comes back in the same order');
});

test('the same profile in gives the same fingerprint out, and a changed profile cannot share it', async () => {
  const first = await call('POST', '/api/v1/profile/for-you/render', student, { tab: 'jobs', profile: PROFILE, items: [{ id: 'job-1' }] });
  const again = await call('POST', '/api/v1/profile/for-you/render', student, { tab: 'jobs', profile: PROFILE, items: [{ id: 'job-1' }] });
  const moved = await call('POST', '/api/v1/profile/for-you/render', student, { tab: 'jobs', profile: CHANGED, items: [{ id: 'job-1' }, { id: 'job-9' }] });
  assert.equal(first.body.render.fingerprint, again.body.render.fingerprint, 'same profile, same fingerprint');
  assert.notEqual(moved.body.render.fingerprint, first.body.render.fingerprint, 'a changed profile is detectably different');
});

test('one account cannot read another account\'s render', async () => {
  const made = await call('POST', '/api/v1/profile/for-you/render', student, { tab: 'jobs', profile: PROFILE, items: [{ id: 'job-1' }] });
  const stolen = await call('GET', `/api/v1/profile/for-you/render/${made.body.render.id}`, other);
  assert.equal(stolen.status, 404);
  const list = await call('GET', '/api/v1/profile/for-you/renders', other);
  assert.deepEqual(list.body.renders, [], 'and its own list does not carry it');
});

test('the account lists its own renders newest first', async () => {
  const list = await call('GET', '/api/v1/profile/for-you/renders?limit=3', student);
  assert.equal(list.status, 200);
  assert.ok(list.body.renders.length >= 2);
  assert.ok(list.body.renders[0].fingerprint, 'each row carries the profile it was drawn under');
});

/* ------------------------------------------------------------------ the page */

function mountPage(profile, api, catalogue) {
  const storage = { 'hyt.profile.student-1': JSON.stringify(profile) };
  const document = {
    /* complete, so the module boots and loads its catalogue: the render record is written by the
       path that scores a tab, and that path needs the data a page has after boot */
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
    fetch: (url) => {
      const name = String(url);
      if (name.indexOf('jobs-live') >= 0) return Promise.resolve({ ok: true, json: () => Promise.resolve({ jobs: catalogue.jobs }) });
      if (name.indexOf('opportunities') >= 0) return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ skills: {} }) });
    },
    HYT_API: api,
    HYT_CATALOG: {
      syncCatalog: () => Promise.resolve(),
      getAllCourses: () => catalogue.courses,
      getAllOpportunities: () => [],
      jobIdentity: (j) => String(j.id),
    },
    HYT_SESSION: { id: 'student-1', email: 'student@example.test', role: 'student' },
  };
  window.window = window;
  window.self = window;
  window.localStorage = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null),
    setItem: (k, v) => { storage[k] = String(v); },
    removeItem: (k) => { delete storage[k]; },
  };
  const ctx = {
    window, document, console, setTimeout, clearTimeout, setInterval, clearInterval, Promise,
    fetch: window.fetch, localStorage: window.localStorage,
    navigator: { userAgent: 'node' }, getComputedStyle: () => ({ getPropertyValue: () => '' }),
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'frontend/js/labels.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'frontend/js/for-you.js'), 'utf8'), ctx);
  return window.HYT_FOR_YOU;
}

const CATALOGUE = {
  courses: [],
  jobs: [
    { id: 'job-1', title: 'Data analyst', company: 'Acme', location: 'Cairo', country: 'Egypt', skills: ['SQL', 'Excel'], description: 'SQL and Excel reporting', apply_url: 'https://example.test/apply/1' },
    { id: 'job-2', title: 'Data engineer', company: 'Beta', location: 'Cairo', country: 'Egypt', skills: ['SQL', 'Python'], description: 'SQL pipelines', apply_url: 'https://example.test/apply/2' },
    { id: 'job-3', title: 'Chef', company: 'Gamma', location: 'Cairo', country: 'Egypt', skills: ['cooking'], description: 'kitchen', apply_url: 'https://example.test/apply/3' },
  ],
};

test('the page records the list it drew, with the profile it drew it under', async () => {
  const sent = [];
  const api = { request: (p, o) => { sent.push({ path: p, method: o && o.method, body: o && o.body }); return Promise.resolve({ success: true }); } };
  const page = mountPage(PROFILE, api, CATALOGUE);
  await new Promise((r) => setTimeout(r, 120));
  const list = page.renderedList('jobs');
  assert.ok(list.length, 'the tab drew something');
  await new Promise((r) => setTimeout(r, 20));
  const post = sent.find((c) => c.path === '/profile/for-you/render');
  assert.ok(post, 'the render was offered to the account');
  assert.equal(post.method, 'POST');
  assert.equal(post.body.tab, 'jobs');
  assert.equal(post.body.profile.targetRole, 'Data analyst');
  assert.deepEqual(post.body.items.map((i) => i.id), list.map((m) => m.record.id), 'the ids are in the order they were drawn');
  assert.equal(post.body.items[0].score, Math.round(list[0].sortKey * 1000) / 1000);
});

test('the same list drawn again is not recorded twice', async () => {
  const sent = [];
  const api = { request: (p, o) => { sent.push({ path: p, method: o && o.method }); return Promise.resolve({ success: true }); } };
  const page = mountPage(PROFILE, api, CATALOGUE);
  await new Promise((r) => setTimeout(r, 120));
  page.renderedList('jobs');
  page.renderedList('jobs');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(sent.filter((c) => c.path === '/profile/for-you/render').length, 1);
});

test('a changed profile draws a different list, and it is recorded as a different profile', async () => {
  const sent = [];
  const api = { request: (p, o) => { sent.push({ path: p, method: o && o.method, body: o && o.body }); return Promise.resolve({ success: true }); } };
  /* a profile whose skills point at the kitchen, so the change to data skills moves the ranking
     rather than only the fingerprint */
  const chef = { v: 1, targetRole: 'Chef', skills: ['cooking'], country: 'Egypt', city: 'Cairo', remoteOk: false };
  const page = mountPage(chef, api, CATALOGUE);
  await new Promise((r) => setTimeout(r, 120));
  const before = page.renderedList('jobs').map((m) => m.record.id);
  page.saveProfile({ targetRole: 'Data analyst', skills: ['SQL', 'Excel'] });
  const after = page.renderedList('jobs').map((m) => m.record.id);
  await new Promise((r) => setTimeout(r, 20));
  const posts = sent.filter((c) => c.path === '/profile/for-you/render');
  assert.equal(posts.length, 2, 'the changed profile is its own render');
  assert.notEqual(fingerprint(posts[0].body.profile), fingerprint(posts[1].body.profile), 'detectably different');
  assert.ok(before.length && after.length, 'both lists drew something');
  assert.notDeepEqual(after, before, 'the list itself moved with the profile');
  assert.deepEqual(posts[0].body.items.map((i) => i.id), before, 'the first render carries the first list');
  assert.deepEqual(posts[1].body.items.map((i) => i.id), after, 'the second render carries the second list, in its order');
});
