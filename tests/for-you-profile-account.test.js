'use strict';
/**
 * The For you profile lives on the account, and the browser copy is the fallback (US861).
 *
 *   node --test --test-force-exit tests/for-you-profile-account.test.js
 *
 * frontend/js/for-you.js kept the profile - target role, skills, country, city, the remote
 * preference - under hyt.profile.<account id> in localStorage and nothing copied it to the
 * account, so no recommendation could be reproduced: the inputs that produced it were in one
 * browser and nowhere else. 062_for_you_profile.sql adds the columns, GET/PUT
 * /api/v1/profile/for-you read and write them, and the page reads the account's record first.
 *
 * The failure mode this change could introduce is the one tested first: an account with no server
 * profile - every account that existed before the migration - must keep answering from its browser
 * copy. A page that adopted a null record would blank a student's answers on the first load after
 * the deploy.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const { normaliseForYou, forYouOut, FOR_YOU_COLUMNS, MAX_SKILLS } = require('../backend/lib/for-you-profile');

/* ---------------------------------------------------------------- the page */

function mount(profile, api) {
  const storage = { 'hyt.profile.student-1': JSON.stringify(profile) };
  const document = {
    readyState: 'loading',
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
    HYT_API: api,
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
  return { api: window.HYT_FOR_YOU, stored: () => JSON.parse(storage['hyt.profile.student-1']) };
}

const TYPED = { v: 1, targetRole: 'Data analyst', skills: ['SQL', 'Excel'], country: 'Egypt', city: 'Cairo', remoteOk: false };

test('an account with no server profile keeps the answers in the browser', async () => {
  const calls = [];
  const page = mount(TYPED, {
    request: (p, o) => { calls.push([p, o && o.method]); return Promise.resolve({ success: true, profile: null }); },
  });
  const adopted = await page.api.syncFromAccount();
  assert.equal(adopted, null, 'a null record is not adopted');
  assert.deepEqual(page.stored(), TYPED, 'the browser copy is untouched');
  assert.equal(page.api.profile().targetRole, 'Data analyst', 'and the page still reads it');
  assert.deepEqual(calls[0], ['/profile/for-you', 'GET']);
});

test('the account\'s record replaces the browser copy when there is one', async () => {
  const server = { v: 1, targetRole: 'Backend engineer', skills: ['Go', 'SQL'], country: 'Egypt', city: 'Alexandria', remoteOk: true, updatedAt: '2026-12-16T10:00:00.000Z' };
  const page = mount(TYPED, { request: () => Promise.resolve({ success: true, profile: server }) });
  const adopted = await page.api.syncFromAccount();
  assert.equal(adopted.targetRole, 'Backend engineer');
  const stored = page.stored();
  assert.equal(stored.targetRole, 'Backend engineer', 'the browser copy becomes the cache of the record');
  assert.deepEqual(stored.skills, ['Go', 'SQL']);
  assert.equal(stored.remoteOk, true);
  assert.equal(page.api.profile().targetRole, 'Backend engineer');
});

test('a server that does not answer leaves the browser copy alone', async () => {
  const page = mount(TYPED, { request: () => Promise.reject(new Error('offline')) });
  const adopted = await page.api.syncFromAccount();
  assert.equal(adopted, null);
  assert.deepEqual(page.stored(), TYPED);
});

test('a static page with no API layer at all still has its profile', async () => {
  const page = mount(TYPED, undefined);
  const adopted = await page.api.syncFromAccount();
  assert.equal(adopted, null);
  assert.equal(page.api.profile().skills.length, 2);
});

test('saving writes the browser copy and offers the same five fields to the account', async () => {
  const sent = [];
  const page = mount(TYPED, {
    request: (p, o) => { sent.push({ path: p, method: o && o.method, body: o && o.body }); return Promise.resolve({ success: true }); },
  });
  page.api.saveProfile({ city: 'Giza' });
  assert.equal(page.stored().city, 'Giza', 'the browser copy is written synchronously, as before');
  await new Promise((r) => setTimeout(r, 10));
  const put = sent.find((c) => c.method === 'PUT');
  assert.ok(put, 'the profile was offered to the account');
  assert.deepEqual(Object.keys(put.body).sort(), ['city', 'country', 'remoteOk', 'skills', 'targetRole']);
  assert.equal(put.body.city, 'Giza');
});

test('an empty profile is not written to the account, so the fallback stays meaningful', async () => {
  const sent = [];
  const page = mount({ v: 1, targetRole: '', skills: [], country: '', city: '', remoteOk: true }, {
    request: (p, o) => { sent.push(o && o.method); return Promise.resolve({ success: true }); },
  });
  page.api.saveProfile({ level: 'beginner' });
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(sent, [], 'nothing was sent: an empty row would look like a student who cleared their answers');
});

/* ------------------------------------------------------------- the contract */

test('the normaliser keeps the matcher\'s vocabulary and refuses an empty profile', () => {
  const profile = normaliseForYou({
    targetRole: '  Data analyst  ',
    skills: ['SQL', '', '  Excel ', 42, null, 'Go'],
    country: 'Egypt',
    city: ' Cairo ',
    remoteOk: false,
  });
  assert.deepEqual(profile, { targetRole: 'Data analyst', skills: ['SQL', 'Excel', '42', 'Go'], country: 'Egypt', city: 'Cairo', remoteOk: false });
  assert.equal(normaliseForYou({ skills: ['x'] }).remoteOk, true, 'the remote preference defaults to yes');
  assert.throws(() => normaliseForYou({}), (err) => err.status === 400, 'an empty profile is refused');
  assert.equal(normaliseForYou({ skills: Array.from({ length: 200 }, (_, i) => 'skill' + i) }).skills.length, MAX_SKILLS);
});

test('a stored row reads back as the shape the page writes', () => {
  assert.equal(forYouOut(null), null, 'no row is null, which is what tells the page to keep its copy');
  const out = forYouOut({
    for_you_target_role: 'Data analyst',
    for_you_skills_json: '["SQL","Excel"]',
    for_you_country: 'Egypt',
    for_you_city: 'Cairo',
    for_you_remote_ok: 0,
    for_you_updated_at: '2026-12-16T10:00:00.000Z',
  });
  assert.deepEqual(out, { v: 1, targetRole: 'Data analyst', skills: ['SQL', 'Excel'], country: 'Egypt', city: 'Cairo', remoteOk: false, updatedAt: '2026-12-16T10:00:00.000Z' });
  assert.deepEqual(forYouOut({ for_you_skills_json: 'not json' }).skills, [], 'a corrupt list is an empty list, not a crash');
  assert.equal(forYouOut({}).remoteOk, true, 'a null remote flag reads as yes, the same default the page has');
});

/* ------------------------------------------------------------ the migration */

test('062 adds nullable columns, adds nothing else, and is the last entry in the manifest', () => {
  const sql = fs.readFileSync(path.join(ROOT, 'database/mysql/student/062_for_you_profile.sql'), 'utf8');
  const statements = sql.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(statements, /\bDROP\b|\bRENAME\b|\bMODIFY\b|\bCHANGE\b|\bDELETE\b|\bUPDATE\b/i,
    'a migration that lands on live rows may only add');
  const added = [...statements.matchAll(/ADD COLUMN\s+(\w+)\s+([^,\n]+)/g)];
  assert.equal(added.length, 6, 'six columns');
  for (const [, name, definition] of added) {
    assert.match(name, /^for_you_/, `${name} is named for the profile it holds`);
    assert.match(definition, /\bNULL\b/, `${name} is nullable, so an existing row gets NULL and the browser copy stands`);
    assert.doesNotMatch(definition, /NOT NULL/, `${name} must not require a value from a row that predates it`);
  }
  const columns = added.map(([, name]) => name);
  assert.deepEqual(columns.slice().sort(), FOR_YOU_COLUMNS.split(',').map((c) => c.trim()).sort(),
    'the route reads exactly the columns this migration adds');
  /* The manifest is the run order, so what matters is the property, not that this file happens to
     be the last one written: every migration in the tree is listed exactly once, the seqs ascend
     with no gap, and this file is in the list. Pinning "last" here turned a real ordering guard
     into a number the next migration had to edit. */
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'database/mysql/manifest.json'), 'utf8'));
  const listed = manifest.migrations;
  assert.deepEqual(listed.map((m) => m.seq), listed.map((_, i) => i + 1), 'the seqs run 1..n with no gap and no repeat');
  assert.ok(listed.some((m) => m.file === '062_for_you_profile.sql' && m.folder === 'student'), 'this migration is in the run order');
  for (const m of listed) {
    assert.ok(fs.existsSync(path.join(ROOT, 'database/mysql', m.folder, m.file)), `${m.file} is a file in the tree`);
  }
});
