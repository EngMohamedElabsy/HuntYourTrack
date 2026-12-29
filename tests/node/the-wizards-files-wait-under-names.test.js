'use strict';
/*
 * The wizard's files wait in one store, under names.
 *
 * The wizard runs before sign-up, so a CV dropped on it and a photo chosen on it have nowhere to go
 * until an account exists. The CV already waited in this browser; the photo needs the same wait. Two
 * stores doing the same job would be two things to fix and forget, so the store holds named entries -
 * 'cv' and 'photo' - and every caller names what it is keeping.
 *
 * What this file holds:
 *   1. one store, and both files named in it;
 *   2. every caller names its entry, so a file can never land in another file's place;
 *   3. take() removes only the entry it read - the rule the per-file hand-off rests on.
 *
 * The hand-off itself (a CV that lands while the photo fails) is proven where it runs, in
 * tests/pending-files-hand-off.test.js, once that half is written.
 *
 *   node --test tests/the-wizards-files-wait-under-names.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const STORE = fs.readFileSync(path.join(ROOT, 'frontend/js/pending-files.js'), 'utf8');
const WIZARD = fs.readFileSync(path.join(ROOT, 'frontend/js/onboarding-flow.js'), 'utf8');
const AUTH = fs.readFileSync(path.join(ROOT, 'frontend/js/auth.js'), 'utf8');

test('one store, under a name that says what it holds', () => {
  assert.equal(fs.existsSync(path.join(ROOT, 'frontend/js/pending-cv.js')), false, 'the CV-only file is gone, not duplicated');
  assert.match(STORE, /window\.HYT_PENDING_FILES = \{ save: save, take: take \}/);
  /* The signature grew a third argument when the wizard started shrinking a photo before it stores it:
     save(name, file, options) writes the prepared record the caller already made, so the store never
     encodes anything itself. The name and the file are still the first two, which is what this holds. */
  assert.match(STORE, /function save\(name, file, options\)/);
  assert.match(STORE, /function take\(name\)/);
});

test('an entry is written under the name it was given, and read by the same name', () => {
  assert.match(STORE, /\}, name\);/, 'the write is keyed by the caller\'s name');
  assert.match(STORE, /store\.get\(name\)/, 'the read asks for that name');
  assert.match(STORE, /if \(row\) store\.delete\(name\);/, 'and only that name is removed');
  assert.match(STORE, /if \(!name\) return Promise\.resolve\(false\);/, 'no name, no write');
  assert.match(STORE, /if \(!name\) return Promise\.resolve\(null\);/, 'no name, no read');
});

test('every caller names its file', () => {
  assert.match(WIZARD, /HYT_PENDING_FILES\.save\('cv', file\)/, 'the wizard keeps the CV under its own name');
  assert.match(AUTH, /store\.take\('cv'\)/, 'sign-up takes the CV by name');
  assert.match(AUTH, /store\.save\('cv', pending\.blob\)/, 'and a failed send puts back that one entry');
  assert.equal(/HYT_PENDING_CV/.test(WIZARD + AUTH), false, 'nothing still calls the CV-only global');
});

test('the pages load the store they call', () => {
  for (const page of ['auth.html', 'onboarding.html']) {
    const html = fs.readFileSync(path.join(ROOT, 'frontend/pages', page), 'utf8');
    assert.match(html, /js\/pending-files\.js/, page + ' loads the store');
    assert.equal(/pending-cv\.js/.test(html), false, page + ' does not load the old one');
  }
});
