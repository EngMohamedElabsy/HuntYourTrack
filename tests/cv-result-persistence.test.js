'use strict';
/* The CV check result has to survive the page. It used to live in the scoring function's memory
   only, so the tile that read "56 overlap with the postings shown" went back to "No CV read yet"
   on the next load and the student had to upload the same file again.

   This test fails without the fix in the plainest way: there is no store to require, so the first
   assertion cannot pass. It then checks the two things that make persistence honest - the row
   comes back with the number that was scored, and it carries the moment it was read so the page
   can say how old it is - and one thing that keeps it from leaking: another account does not see
   it. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'frontend', 'js', 'cv-result-store.js');

/* One window: its own session (who is signed in) over a localStorage that can be shared with a
   later window to model a reload. The session lives in sessionStorage, the way the site keeps it,
   so two accounts can share one machine's localStorage without sharing an identity. */
function fakeWindow(session, shared) {
  const store = shared || new Map();
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); }
  };
  const sessionRaw = session ? JSON.stringify(session) : null;
  const sessionStorage = { getItem: (k) => (k === 'hyt_session_user' ? sessionRaw : null) };
  return { localStorage, sessionStorage, _store: store };
}

/* A fresh window with the module loaded into it is a fresh page load: nothing survives except the
   localStorage the previous window wrote, which is exactly the property under test. */
function load(win) {
  const src = fs.readFileSync(SRC, 'utf8');
  const fn = new Function('window', src);
  fn(win);
  return win.HYT_CV_RESULT;
}

test('a scored CV is still there after a reload, with the number that was scored', () => {
  const before = fakeWindow({ id: 7, email: 'student@example.test' });
  const store = load(before);
  assert.ok(store, 'the CV result store must exist for a result to survive the page');
  store.save({ score: 56, max: 100, basis: 'Average overlap of the postings shown.', skills: 9, postings: 62 });

  // reload: a new window, the same signed-in account, the same localStorage
  const after = fakeWindow({ id: 7, email: 'student@example.test' }, before._store);
  const reloaded = load(after).load();

  assert.ok(reloaded, 'the result must come back after a reload');
  assert.strictEqual(reloaded.score, 56);
  assert.strictEqual(reloaded.max, 100);
  assert.strictEqual(reloaded.skills, 9);
  assert.strictEqual(reloaded.postings, 62);
  assert.ok(reloaded.at > 0, 'the row must carry when it was read');
});

test('the age of the result is sayable, and an old one is not presented as fresh', () => {
  const win = fakeWindow({ id: 7 });
  const store = load(win);
  const now = Date.now();
  assert.strictEqual(store.ageText(now, now), 'read just now');
  assert.strictEqual(store.ageText(now - 4 * 60000, now), 'read 4 minutes ago');
  assert.strictEqual(store.ageText(now - 3 * 3600000, now), 'read 3 hours ago');
  /* past a day the sentence is an absolute stamp, so it still says when rather than pretending
     to be minutes old */
  assert.match(store.ageText(now - 40 * 3600000, now), /^read \w{3} \d{1,2}, \d{4}, /);
});

test('another account does not see the score', () => {
  const a = fakeWindow({ id: 7, email: 'a@example.test' });
  load(a).save({ score: 41, max: 100, skills: 4, postings: 10 });

  // same machine, same localStorage, a different person signed in
  const b = fakeWindow({ id: 8, email: 'b@example.test' }, a._store);
  assert.strictEqual(load(b).load(), null, 'a second account must not inherit the first one\'s result');
});

test('a malformed row is absence, not a figure', () => {
  const win = fakeWindow({ id: 7 });
  const store = load(win);
  win.localStorage.setItem(store.key(), JSON.stringify({ version: 1, score: 'not a number', at: Date.now() }));
  assert.strictEqual(store.load(), null);
  win.localStorage.setItem(store.key(), JSON.stringify({ version: 99, score: 56, at: Date.now() }));
  assert.strictEqual(store.load(), null, 'a row from another version is not read as this one');
});
