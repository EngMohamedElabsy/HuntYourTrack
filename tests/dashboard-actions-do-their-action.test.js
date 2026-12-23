'use strict';
/*
 * Two dashboard links are written as actions, so pressing them does the action.
 *
 * "Add your CV" and "New roadmap" are the owner's words and better than the section names, so the
 * words stay and the press was made to match them. Before: both landed in exactly the state their
 * figure card lands in - section open, no dialog, focus on the body - so the label promised an
 * action the press did not perform. Measured on student.html at 1440: the CV card was already in
 * the same place whether the card or the button was pressed, and the roadmap form was never opened.
 *
 * After, measured at 1440 with a pointer and at 375 with touch:
 *   - "Add your CV": #cv, CV card in view, focus on #cv-choose-btn (pointer) / body (touch);
 *   - "New roadmap": #roadmap, the create box open and in view, focus on #hyt-project-name
 *     (pointer) / body (touch).
 * The touch case is deliberate: a keyboard that arrives before a field has been chosen covers the
 * thing the person was looking at.
 *
 * Run: node --test tests/dashboard-actions-do-their-action.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('both links say which action they perform', () => {
  const frame = read('frontend/js/student-frame.js');
  assert.match(frame, /href="#cv" data-open="cv-form"/, 'the CV link names its action');
  assert.match(frame, /href="#roadmap" data-open="roadmap-form"/, 'the roadmap link names its action');
});

test('a press runs the action after the section has moved', () => {
  const frame = read('frontend/js/student-frame.js');
  const start = frame.indexOf('function openAfterNavigation');
  assert.notStrictEqual(start, -1, 'the handler is where this test looks for it');
  const body = frame.slice(start, start + 1600);
  assert.match(body, /closest\('a\[data-open\]'\)/, 'it is delegated, so a re-rendered panel still works');
  assert.match(body, /openProjectForm/, 'the roadmap link opens the same create box the roadmap page does');
  assert.match(body, /cv-upload-card/, 'the CV link brings its card into view');
  assert.match(body, /\(hover: hover\) and \(pointer: fine\)/, 'and focuses only on a pointer device');
  assert.match(body, /dataset\.hytOpenAfter/, 'it binds once, however many times the panel repaints');
});

test('the roadmap create box does not raise a keyboard on a phone', () => {
  const surface = read('frontend/js/roadmap-surface.js');
  const start = surface.indexOf('function openForm()');
  assert.notStrictEqual(start, -1, 'openForm is where this test looks for it');
  const body = surface.slice(start, start + 1400);
  assert.match(body, /pointerFine/, 'the focus is gated on the pointer, not unconditional');
  assert.match(body, /if \(nameInput && pointerFine\)/, 'the name field is focused only when it should be');
});
