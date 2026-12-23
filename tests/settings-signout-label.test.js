'use strict';
/*
 * A control says what it does, and this one said less.
 *
 * The sign-in tab lists one row per device group, and each row's button revokes the OTHER sessions
 * on that device - it does not sign the reader out of the one they are using. The label said "Sign
 * out", three rows of it, so the middle one was the easiest to misread, and a person could expect
 * the press to end their own session.
 *
 * Measured on student.html at 1440 and 375: three rows, each with a device name and a session
 * count, buttons 81px wide reading "Sign out" before and 181px reading "Sign out other sessions"
 * after, with the rows, the counts and the order unchanged.
 *
 * What this guards: the label says what the press does, the accessible name says which device, and
 * the row keeps the device name and the count - a button that says "this device" without naming it
 * would be the same fault in a different word.
 *
 * Run: node --test tests/settings-signout-label.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'frontend', 'pages', 'student.html'), 'utf8');

/* The session-list renderer: from the device grouping to the end of the button handler. */
function renderer() {
  const start = page.indexOf('const groupOf = (sessions)');
  assert.notStrictEqual(start, -1, 'the device grouping is where this test looks for it');
  return page.slice(start, page.indexOf('load();', start));
}

test('the device row button says it signs out the other sessions', () => {
  const src = renderer();
  assert.match(src, /btn\.textContent = 'Sign out other sessions'/, 'the label names what it revokes');
  assert.ok(!/btn\.textContent = 'Sign out';/.test(src), 'no bare "Sign out" is left in this renderer');
});

test('the accessible name names the device', () => {
  const src = renderer();
  assert.match(src, /setAttribute\('aria-label', 'Sign out the other sessions on ' \+ g\.label\)/,
    'a screen reader hears which device, not only what happens');
});

test('the row still names the device and the count', () => {
  const src = renderer();
  assert.match(src, /title\.textContent = g\.label/, 'the device name stays on the row');
  assert.match(src, /sessions from this device/, 'and so does the count behind it');
});
