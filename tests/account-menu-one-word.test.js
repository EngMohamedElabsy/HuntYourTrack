'use strict';
/*
 * One word for one row, on both bars.
 *
 * The account menu is one component drawn in two places: the workspace chip and the public top bar.
 * The rows were the same five in the same order, but the saved row read "Saved items" on the public
 * bar and "Saved" in the workspace - the only difference a person crossing from a course page into
 * the workspace could see. Measured on courses.html and student.html: both menus listed
 * Notifications, My dashboard, Saved, Settings, Sign out, and the destinations stayed as they were
 * (student.html#saved from the public bar, #saved inside the workspace).
 *
 * Run: node --test tests/account-menu-one-word.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('the public bar labels the saved row the same way the workspace does', () => {
  const src = read('frontend/js/topbar-account.js');
  assert.match(src, /saved: 'Saved',/, 'ROW_LABELS carries the workspace word');
  assert.ok(!/saved: 'Saved items'/.test(src), 'the longer label is gone');
  assert.ok(!/linkRow\('saved', 'Saved items'/.test(src), 'and so is the second copy of it');
});

test('the destinations did not move', () => {
  const src = read('frontend/js/topbar-account.js');
  /* One component draws the menu on both surfaces, so the destination is resolved once: a student
     goes to the workspace's own #saved, and a seat without a workspace goes to the catalogue. */
  assert.match(src, /var savedHref = role === 'student' \? portal \+ '#saved' : base\(\) \+ 'courses\.html';/,
    'a student still lands on the workspace saved section');
});
