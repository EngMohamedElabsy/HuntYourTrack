'use strict';
/**
 * A delete does not then ask the server to log out of the session it just destroyed.
 *
 * Deleting an account revokes every session it had, so the browser's tidy-up call could only come
 * back 401 - which it did, in the network log of a real delete, right after the 200 that deleted the
 * account. The local half of a logout is still needed: purge this browser's account state and drop
 * the token. `logout({ server: false })` is that half.
 *
 * Measured after the change: one `/auth/account` 200, no `/auth/logout`, landing on
 * index.html?account=deleted.
 *
 * Run: node --test tests/delete-no-logout.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('the delete path does not ask the server to log out of a session it just destroyed', () => {
  const page = read('frontend/pages/student.html');
  const start = page.indexOf('await window.HYT_API.deleteAccount');
  assert.notStrictEqual(start, -1, 'the delete handler is where this test looks for it');
  const after = page.slice(start, start + 900);
  assert.match(after, /logout\(\{ server: false \}\)/, 'the local half only, after a successful delete');
  assert.ok(!/HYT_API\.logout\(\)/.test(after), 'no bare logout that would post to /auth/logout');
});

test('logout honours the server:false flag', () => {
  const api = read('frontend/js/api.js');
  assert.match(api, /const endOnServer = !\(options && options\.server === false\);/, 'the flag is read');
  assert.match(api, /if \(endOnServer && token && demoOn\(\)\)/, 'the demo logout is skipped when asked');
  assert.match(api, /endOnServer && token && !serverIsOff\(\)/, 'and so is the real one');
});
