'use strict';
/*
 * One photo compressor, and the dock is not it.
 *
 * The rule this holds: a photo is shrunk in exactly one place, frontend/js/photo-prepare.js, and
 * every caller reaches it through window.HYT_PHOTO. The dock used to carry its own copy - the same
 * six steps, the same 60,000-character cap, a different sentence on failure - and a second copy is
 * how the two drift apart.
 *
 * The test asserts the shape rather than the behaviour: no canvas work outside the module, the dock
 * exporting a delegate that rejects when the module is absent, the call sites using that delegate,
 * and the pages that run the dock loading the module first.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('every avatar photo goes through the shared module', () => {
  /* The avatar job is one job: a data URL under 60,000 characters at 160 pixels and below. Three
     files used to do it - the dock, the profile and the sign-up wizard - and all three now call
     window.HYT_PHOTO. achievements.js is NOT in this list and is not a copy: a proof photo is fitted
     to 1600px at quality 0.85 inside a 2,800,000-character budget (achievements.js:46-49), which is
     a different job with different constants, and folding it here would shrink every certificate
     to an avatar. The assertion below keeps that distinction explicit instead of leaving it to a
     comment: a file may encode a JPEG only if it declares a budget that is not the avatar's. */
  const AVATAR_FILES = ['frontend/js/workspace-dock.js', 'frontend/js/student-profile.js', 'frontend/js/auth.js'];
  for (const file of AVATAR_FILES) {
    const text = read(file);
    assert.ok(!/toDataURL\s*\(\s*['"]image\/jpeg/.test(text),
      `${file} still encodes an avatar itself instead of calling window.HYT_PHOTO`);
  }
  const auth = read('frontend/js/auth.js');
  assert.ok(/window\.HYT_PHOTO\.prepare\(pending\.blob\)/.test(auth), 'auth.js does not prepare the wizard photo through the module');
  assert.ok(!/function preparePhotoForAccount/.test(auth), 'auth.js still carries its own copy of the compressor');
});

test('a file that encodes a JPEG must declare a budget that is not the avatar cap', () => {
  const files = fs.readdirSync(path.join(ROOT, 'frontend/js')).filter((n) => n.endsWith('.js'));
  for (const name of files) {
    if (name === 'photo-prepare.js') continue;
    const text = read(`frontend/js/${name}`);
    if (!/toDataURL\s*\(\s*['"]image\/jpeg/.test(text)) continue;
    assert.ok(/MEDIA_MAX_CHARS|IMAGE_MAX_DIM/.test(text),
      `frontend/js/${name} encodes a JPEG without declaring a budget of its own, so it is a second avatar compressor`);
  }
});

test('the dock delegates and names no second compressor', () => {
  const dock = read('frontend/js/workspace-dock.js');
  assert.ok(!/compressAvatarFile/.test(dock), 'the dock still names its old compressor');
  assert.ok(/function prepareAvatar\(/.test(dock), 'the dock no longer exports a prepareAvatar');
  assert.ok(/window\.HYT_PHOTO\.prepare\(file\)/.test(dock), 'prepareAvatar does not call the shared module');
});

test('every page that runs the dock loads the module first', () => {
  for (const page of ['admin', 'provider-settings', 'student', 'employer']) {
    const text = read(`frontend/pages/${page}.html`);
    const module = text.indexOf('js/photo-prepare.js');
    const dock = text.indexOf('js/workspace-dock.js');
    assert.ok(module !== -1, `${page}.html does not load js/photo-prepare.js`);
    assert.ok(dock !== -1, `${page}.html does not load js/workspace-dock.js`);
    assert.ok(module < dock, `${page}.html loads the dock before the photo module`);
  }
});

test('the profile delegates too, so both surfaces share one implementation', () => {
  const profile = read('frontend/js/student-profile.js');
  assert.ok(/HYT_PHOTO/.test(profile), 'student-profile.js does not use the shared module');
  assert.ok(!/toDataURL\s*\(\s*['"]image\/jpeg/.test(profile), 'student-profile.js still encodes its own photo');
});
