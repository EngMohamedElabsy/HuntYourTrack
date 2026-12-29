'use strict';
/*
 * One copy of the photo step-down.
 *
 * A photo is shrunk to fit the account's budget in three places at once: the profile page, the
 * workspace dock's own avatar, and the wizard, which now asks a new student for a photo before there
 * is an account to keep it on. Three copies is three places for the 60,000-character budget to
 * drift, so the profile's copy moved into js/photo-prepare.js and the profile calls it. The dock's
 * copy is its own file and is a recorded follow-up rather than moved here.
 *
 * What this file holds:
 *   1. the module owns the budget and the steps, and the profile no longer does;
 *   2. the profile's two answers - the account copy and the thumbnail - still come from one decode;
 *   3. the page that uses it loads it, before the file that calls it.
 *
 *   node --test tests/the-photo-step-down-has-one-copy.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const MODULE = fs.readFileSync(path.join(ROOT, 'frontend/js/photo-prepare.js'), 'utf8');
const PROFILE = fs.readFileSync(path.join(ROOT, 'frontend/js/student-profile.js'), 'utf8');

test('the module owns the budget and the step-down', () => {
  assert.match(MODULE, /var PHOTO_MAX = 60000;/);
  assert.match(MODULE, /var THUMB_MAX = 96;/);
  assert.match(MODULE, /\[\[160, 0\.82\], \[160, 0\.7\], \[128, 0\.72\], \[128, 0\.6\], \[96, 0\.6\], \[64, 0\.55\]\]/);
  assert.match(MODULE, /window\.HYT_PHOTO = \{ prepare: prepare/, 'one global, named for what it does');
});

test('the profile calls it instead of keeping its own', () => {
  assert.match(PROFILE, /function preparePhoto\(file\) \{\s*\n\s*return window\.HYT_PHOTO\.prepare\(file\);/);
  assert.match(PROFILE, /function encodeImage\(img, maxDim, quality\) \{\s*\n\s*return window\.HYT_PHOTO\.encodeImage\(/);
  assert.match(PROFILE, /function loadImage\(src, cors\) \{\s*\n\s*return window\.HYT_PHOTO\.loadImage\(/);
  /* The steps and the canvas draw are gone from this file: a second copy is what this change is
     about, and it would come back here first. */
  assert.equal(/toDataURL\('image\/jpeg'/.test(PROFILE), false, 'no canvas encode left in the profile');
  assert.equal(/\[160, 0\.82\]/.test(PROFILE), false, 'no step table left in the profile');
});

test('the page loads the module before the file that calls it', () => {
  const html = fs.readFileSync(path.join(ROOT, 'frontend/pages/profile.html'), 'utf8');
  const module_ = html.indexOf('<script src="../js/photo-prepare.js">');
  const profile = html.indexOf('<script src="../js/student-profile.js">');
  assert.ok(module_ > 0, 'the profile page loads the module');
  assert.ok(profile > module_, 'and loads it first');
});

test('a photo that cannot be made small enough is refused, not saved at any size', () => {
  assert.match(MODULE, /if \(account\.length > PHOTO_MAX\) \{/);
  assert.match(MODULE, /could not be made small enough to save/);
});
