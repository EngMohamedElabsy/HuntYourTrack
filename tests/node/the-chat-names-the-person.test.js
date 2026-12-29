'use strict';
/*
 * The chat names the person, and dates the day.
 *
 * The bubble used to print the literal word "Account" whenever it had no name for the writer. That
 * is a field label in the place a person's name belongs, and the owner named it the first time he
 * looked at the chat. Sixteen places in js/messages.js carried it as a fallback.
 *
 * One function now decides every name the chat prints, and this test is what stops a seventeenth
 * appearing: it counts the literal in the source, and it holds the one place that is allowed to
 * keep it - the guard inside personLabel, which refuses a stored "Account" rather than showing it.
 *
 * It also holds the shape he asked for, in the app he named: the time under the name on every
 * message, and the date once, as a line of its own, where the day changes.
 *
 * Run: node --test tests/the-chat-names-the-person.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const SRC = path.join(ROOT, 'frontend', 'js', 'messages.js');
const src = fs.readFileSync(SRC, 'utf8');

test('the literal is a guard, not a label', () => {
  const hits = src.match(/'Account'/g) || [];
  assert.strictEqual(hits.length, 1, 'exactly one \'Account\' literal survives: the guard in personLabel');
  /* and it survives for the right reason: it is compared against, never printed */
  assert.match(src, /name !== 'Account'/, 'the one literal is the guard that refuses a stored label');
  assert.ok(!/esc\([^)]*\|\|\s*'Account'\)/.test(src), 'nothing falls back to the word as a name');
  assert.ok(!/>'\s*\+\s*'Account'/.test(src), 'and nothing prints it');
});

test('every name the chat prints comes from one function', () => {
  assert.match(src, /function personLabel\(o, isAdmin\)/, 'the rule exists in one place');
  /* the eight places that print a name route through it, or through a record it already labelled */
  const uses = src.match(/personLabel\(/g) || [];
  assert.ok(uses.length >= 3, 'the helper is the one asking, at the bubble, the row and the composer');
});

test('a person is a name, a number, or an address - never a placeholder', () => {
  assert.match(src, /var phone = String\(\(o && o\.phone\) \|\| ''\)\.trim\(\);/, 'the phone is asked for');
  assert.match(src, /if \(email\) return email;/, 'then the address');
  assert.match(src, /if \(isAdmin\) return 'HuntYourTrack';/, 'the product speaks as the product');
});

test('the time sits at the bottom of the bubble, and the date is a line of its own', () => {
  assert.match(src, /<span class="hyt-msg-who">/, 'the name has its own element');
  assert.match(src, /class="hyt-msg-foot"/, 'the bubble has a foot for the time');
  assert.match(src, /<span class="hyt-msg-when">' \+ esc\(clockOf\(m\.at\)\)/, 'the time is in it, on every message');
  assert.match(src, /class="hyt-msg-day"/, 'the day is a separator');
  /* the separator is drawn where the day changes, not under every bubble */
  assert.match(src, /!prev \|\| dayOf\(prev\.at\) !== dayOf\(m\.at\)/, 'the separator follows the day change');
  assert.ok(!/hyt-msg-date/.test(src), 'a date on every bubble is not the app he named');
});

test('the product carries its own mark', () => {
  assert.match(src, /class="hyt-msg-ava is-product"[^]*?assets\/favicon\.svg/, 'the mark is the site\'s own favicon');
  /* The initials come from HYT_CARD_IDENTITY, which is the one place that decides them. This used to
     read initialsOf(label), a rule of messages.js's own; scripts/ci/card-identity.js fails a file that
     keeps a second initials rule, because two rules drew two monograms beside one name. The claim is
     unchanged - a person is drawn with their initials, from the same answer as the name - so the
     assertion follows the call, not the old function name. */
  assert.match(src, /HYT_CARD_IDENTITY\.initials\(label\)/, 'a person is drawn with their initials, from the same answer as the name');
});


test('the tick claims only what the server can back', () => {
  assert.match(src, /function tickHtml\(m\)/, 'one place draws it');
  assert.match(src, /m\.read === true \|\| m\.read === 1 \|\| !!m\.readAt \|\| !!m\.read_at/, 'read comes from the record');
  /* the word may appear in prose elsewhere; what must not appear is a delivered STATE in the tick */
  assert.ok(!/tickHtml[\s\S]{0,700}delivered/i.test(src), 'the tick does not claim a delivered state the schema does not hold');
  assert.match(src, /hyt-msg-tick is-read/, 'read is the lit pair');
});
