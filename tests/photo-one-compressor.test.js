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

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('the dock and the profile both go through the shared module', () => {
  /* Deliberately scoped to the two surfaces this fold covers. Two more compressors exist in the tree
     and are NOT covered here, because folding them is a separate change with its own call sites:
     frontend/js/achievements.js (a proof photo) and frontend/js/auth.js (the sign-up photo). The
     check below is written so that adding them is a matter of extending the list, not rewriting the
     rule - and so that a new third copy in either of these two files fails today. */
  for (const file of ['frontend/js/workspace-dock.js', 'frontend/js/student-profile.js']) {
    const text = read(file);
    assert.ok(!/toDataURL\s*\(\s*['"]image\/jpeg/.test(text),
      `${file} still encodes a photo itself instead of calling window.HYT_PHOTO`);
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
