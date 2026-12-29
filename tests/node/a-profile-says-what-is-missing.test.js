'use strict';
/*
 * A profile says what is missing from it, and every line goes to the control that fixes it.
 *
 * The owner's item: a checklist of what is left on a new student's profile. Two rules decide the
 * shape, and both are about what the reader can do next rather than what they have failed to do:
 *   - a row that is already done is not drawn, and a profile with nothing missing draws no card;
 *   - a row goes somewhere that fixes it. A line naming a gap with no way to close it is a list of
 *     faults, so every destination here is either a control on this page or the roadmap page.
 *
 * What this file holds:
 *   1. the four things the card can name, and the condition that removes each one;
 *   2. every destination is a real anchor in this page, or the roadmap page;
 *   3. the card is drawn for the owner only, above the add form it points at.
 *
 *   node --test tests/a-profile-says-what-is-missing.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const PROFILE = fs.readFileSync(path.join(ROOT, 'frontend/js/student-profile.js'), 'utf8');

function bodyOf(name) {
  const at = PROFILE.indexOf('function ' + name + '(');
  assert.ok(at > 0, name + '() is in the file');
  const next = PROFILE.indexOf('\n    function ', at + 10);
  return PROFILE.slice(at, next > 0 ? next : PROFILE.length);
}

test('each thing the card can name has a condition that takes it off', () => {
  const fn = bodyOf('checklistCard');
  assert.match(fn, /if \(!model\.photo\)/, 'a photo');
  assert.match(fn, /if \(!\(model\.courses \|\| \[\]\)\.length && !\(model\.achievements \|\| \[\]\)\.length && !\(model\.certificates \|\| \[\]\)\.length\)/, 'something finished');
  assert.match(fn, /if \(!\(model\.links \|\| \[\]\)\.length\)/, 'a link');
  assert.match(fn, /if \(!model\.track\)/, 'a track');
  assert.match(fn, /if \(!rows\.length\) return null;/, 'nothing missing, no card');
});

test('every row goes to a control that exists', () => {
  const fn = bodyOf('checklistCard');
  const targets = [...fn.matchAll(/where: '([^']+)'/g)].map((m) => m[1]);
  assert.ok(targets.length >= 4, 'four destinations');
  for (const target of targets) {
    if (target.startsWith('#')) {
      const id = target.slice(1);
      assert.ok(PROFILE.indexOf("'" + id + "'") > 0, id + ' is an id this page sets');
    } else {
      assert.ok(fs.existsSync(path.join(ROOT, 'frontend/pages', target)), target + ' is a page in this repo');
    }
  }
});

test('the card is the owner\'s, and it sits above the form it points at', () => {
  const render = bodyOf('renderMain');
  const owner = render.indexOf("if (state.mode === 'owner') {");
  const card = render.indexOf('checklistCard(state.model)', owner);
  const identityCard = render.indexOf('identity.appendChild(profileCard(state.model))', owner);
  const add = render.indexOf('addCard()', owner);
  assert.ok(owner > 0 && card > owner, 'drawn in the owner branch');
  assert.ok(card < identityCard, 'above the identity card it points into');
  assert.ok(card < add, 'and above the add form');
  assert.equal(/checklistCard/.test(bodyOf('noneCard')), false, 'never on a page with no profile');
});

test('a row is a link and a reason, not a score', () => {
  const fn = bodyOf('checklistCard');
  assert.match(fn, /h\('a', 'pf-checklist-link', row\.what\)/);
  assert.match(fn, /what: 'Add a photo'/);
  assert.match(fn, /what: 'Choose a track'/);
  assert.match(fn, /h\('span', 'pf-checklist-hint', row\.hint\)/);
  assert.equal(/%/.test(fn), false, 'no percentage: this is what is left, not how far along');
});
