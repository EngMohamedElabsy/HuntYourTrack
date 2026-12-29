'use strict';
/*
 * Signing out ends the account's own state, not only the token.
 *
 * The defect this holds shut: after sign-out the browser still held the previous person's roadmap
 * (hyt_roadmap_v2::<their uuid>::<track>), the track it remembered, the achievements mirror, the
 * profile record with the links they typed, their favourites, their saved jobs and their support
 * threads - and the lists an older version kept under one name with no account in it. On a shared
 * laptop, or on the demo seat several people sign into, the next person read them.
 *
 * Two rules are asserted, because they are what makes this a class rather than one key:
 *   - a key that carries the account's uuid or email goes when that account signs out, whichever
 *     module wrote it, and a key scoped to `guest` stays because it belongs to the browser;
 *   - a different account signing in on the same browser takes nothing from the one before it.
 *
 * The test drives the shipped file (frontend/js/api.js) in a VM with a storage of its own, so it
 * asserts what a page does, not a copy of the logic.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const API_SOURCE = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'js', 'api.js'), 'utf8');

const STUDENT = { id: 'cbf539df-19eb-463f-a2ab-f663362ea353', email: 'student@huntyourtrack.local', name: 'Mariam Adel', role: 'student' };
const ADMIN = { id: '7222ccf6-8f91-47ad-bfe0-b8764e4b1cbd', email: 'admin@huntyourtrack.local', name: 'Platform Admin', role: 'admin' };

function storage(seed) {
  const map = new Map(Object.entries(seed || {}));
  return {
    get length() { return map.size; },
    key(i) { return Array.from(map.keys())[i]; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    _map: map
  };
}

function loadPage(localSeed, sessionSeed) {
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.localStorage = storage(localSeed);
  sandbox.sessionStorage = storage(sessionSeed);
  sandbox.console = console;
  sandbox.fetch = () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ success: true }) });
  vm.createContext(sandbox);
  vm.runInContext(API_SOURCE, sandbox, { filename: 'frontend/js/api.js' });
  return sandbox;
}

const keys = (store) => Array.from(store._map.keys()).sort();

/* What a browser holds after one student has used the product: their own keys, the guest keys the
   same browser built before they signed in, and the preferences that belong to the device. */
function signedInBrowser() {
  return {
    local: {
      hyt_token: 'header.payload.signature',
      hyt_session_user: JSON.stringify(STUDENT),
      hyt_mock_user: JSON.stringify(STUDENT),
      // the account's own state, keyed the way the modules key it
      ['hyt_roadmap_v2::' + STUDENT.id + '::all']: '{"ids":["c-1"],"done":{"c-1":true}}',
      ['hyt_roadmap_track::' + STUDENT.id]: 'ai-deeplearning',
      ['hyt_achievements_v1::' + STUDENT.id]: '{"items":[{"title":"A certificate"}]}',
      ['hyt_profile_v1::' + STUDENT.id]: '{"links":[{"title":"Portfolio","url":"https://example.test"}]}',
      ['hyt_favorites_v1_' + STUDENT.email]: '{"courses":["course-ai-01"]}',
      ['hyt_enrolled_courses_v1_' + STUDENT.email]: '["course-ai-02"]',
      ['hyt_notifications_read_v1_' + STUDENT.email]: '["n-1"]',
      ['hyt_follows_v1_' + STUDENT.email]: '["provider:x"]',
      ['hyt_job_saved_v1_' + STUDENT.email]: '["job-1"]',
      ['hyt.onboarding.answers.' + STUDENT.email]: '{"path":"student"}',
      ['hyt.profile.' + STUDENT.id]: '{"track":"ai"}',
      ['hyt_threads_v1_' + STUDENT.email]: '[{"id":"thr-1"}]',
      // the single-name lists an older version wrote
      hyt_follows_v1: '["provider:y"]',
      hyt_notifications_v1: '[{"id":"n-2"}]',
      hyt_follow_feed_v1: '{"seen":1}',
      hyt_notifications_read_v1: '["n-3"]',
      hyt_threads_v1: '[{"id":"thr-old"}]',
      hyt_saved_bookmarks: '["course-ai-03"]',
      hyt_support_chats_v1: '[{"id":"legacy-1"}]',
      hyt_course_reports_v1: '[{"id":"rep-1"}]',
      hyt_admin_activity_v1: '[{"what":"something"}]',
      hyt_roadmap_v1: '{"ids":["legacy-step"]}',
      // the browser's own state: nobody's account, and it has to survive
      'hyt_roadmap_v2::guest::all': '{"ids":["g-1"]}',
      hyt_favorites_v1_guest: '{"courses":["course-guest"]}',
      hyt_job_saved_v1_guest: '["job-guest"]',
      hyt_theme: 'dark',
      hyt_ui_prefs_v1: '{"rail":true}',
      hyt_search_facets_v1: '{"discipline":["computing"]}',
      hyt_saved_emails: '["student@huntyourtrack.local"]',
      hytApiBase: 'http://127.0.0.1:3000',
      // a second account that used this browser earlier and signed out properly
      ['hyt_favorites_v1_' + ADMIN.email]: '{"courses":["course-x"]}'
    },
    session: { hyt_token: 'header.payload.signature', hyt_session_user: JSON.stringify(STUDENT) }
  };
}

test('signing out removes the account\'s own state and leaves the browser\'s', async () => {
  const seed = signedInBrowser();
  const page = loadPage(seed.local, seed.session);
  assert.ok(page.HYT_API && typeof page.HYT_API.logout === 'function', 'the page exposes logout');

  await page.HYT_API.logout();

  const after = keys(page.localStorage);
  const own = [
    'hyt_roadmap_v2::' + STUDENT.id + '::all',
    'hyt_roadmap_track::' + STUDENT.id,
    'hyt_achievements_v1::' + STUDENT.id,
    'hyt_profile_v1::' + STUDENT.id,
    'hyt_favorites_v1_' + STUDENT.email,
    'hyt_enrolled_courses_v1_' + STUDENT.email,
    'hyt_notifications_read_v1_' + STUDENT.email,
    'hyt_follows_v1_' + STUDENT.email,
    'hyt_job_saved_v1_' + STUDENT.email,
    'hyt.onboarding.answers.' + STUDENT.email,
    'hyt.profile.' + STUDENT.id,
    'hyt_threads_v1_' + STUDENT.email
  ];
  own.forEach((key) => assert.ok(!after.includes(key), 'the account\'s own key is gone: ' + key));

  /* The single-name lists an older version wrote: each holds one person's rows under a name with
     no person in it, so they go too. */
  ['hyt_follows_v1', 'hyt_notifications_v1', 'hyt_follow_feed_v1', 'hyt_notifications_read_v1',
    'hyt_threads_v1', 'hyt_saved_bookmarks', 'hyt_support_chats_v1', 'hyt_course_reports_v1',
    'hyt_admin_activity_v1', 'hyt_roadmap_v1'].forEach((key) => {
    assert.ok(!after.includes(key), 'the unscoped list is gone: ' + key);
  });

  /* The browser's own state is not a person's: a plan built before signing in is still there to
     be adopted, and the preferences belong to the device. */
  ['hyt_roadmap_v2::guest::all', 'hyt_favorites_v1_guest', 'hyt_job_saved_v1_guest', 'hyt_theme',
    'hyt_ui_prefs_v1', 'hyt_search_facets_v1', 'hyt_saved_emails', 'hytApiBase'].forEach((key) => {
    assert.ok(after.includes(key), 'the browser\'s own key survives: ' + key);
  });

  /* Somebody else's keys are not this account's to remove. */
  assert.ok(after.includes('hyt_favorites_v1_' + ADMIN.email), 'another account\'s key is untouched');

  /* The session itself is gone from both stores. */
  assert.strictEqual(page.localStorage.getItem('hyt_token'), null);
  assert.strictEqual(page.sessionStorage.getItem('hyt_token'), null);
  assert.strictEqual(page.localStorage.getItem('hyt_session_user'), null);
});

test('a different account signing in on the same browser leaves nothing of the last one', async () => {
  const seed = signedInBrowser();
  const page = loadPage(seed.local, seed.session);
  page.fetch = () => Promise.resolve({
    ok: true,
    status: 200,
    headers: { get: () => 'application/json' },
    text: () => Promise.resolve(JSON.stringify({ success: true, user: ADMIN })),
    json: () => Promise.resolve({ success: true, user: ADMIN })
  });

  await page.HYT_API.me();

  const after = keys(page.localStorage);
  assert.ok(!after.includes('hyt_roadmap_v2::' + STUDENT.id + '::all'), 'the previous account\'s plan is gone');
  assert.ok(!after.includes('hyt_favorites_v1_' + STUDENT.email), 'the previous account\'s favourites are gone');
  assert.ok(after.includes('hyt_favorites_v1_' + ADMIN.email), 'the account signing in keeps its own');
  assert.ok(after.includes('hyt_theme'), 'the device keeps its preferences');
  assert.strictEqual(JSON.parse(page.localStorage.getItem('hyt_session_user')).email, ADMIN.email);
});

test('a key for an account is named after it, and a signed-out key is the browser\'s', () => {
  const seed = signedInBrowser();
  const page = loadPage(seed.local, seed.session);
  assert.strictEqual(page.HYT_USER_STATE.scopedKey('hyt_example_v1'), 'hyt_example_v1_' + STUDENT.email);

  page.localStorage.removeItem('hyt_session_user');
  page.sessionStorage.removeItem('hyt_session_user');
  page.localStorage.removeItem('hyt_mock_user');
  page.sessionStorage.removeItem('hyt_mock_user');
  assert.strictEqual(page.HYT_USER_STATE.scopedKey('hyt_example_v1'), 'hyt_example_v1_guest');
});
