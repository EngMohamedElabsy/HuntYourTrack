'use strict';
/**
 * The details control's destination, and what it does when there is none.
 *
 * The square between View details and the bookmark leaves the site for the course's own page on the
 * platform that publishes it. Three things about it were decided on 26 December and each of them is
 * the kind a later change would undo without noticing:
 *
 *   1. The arrow points straight up. It reads as "back to top" to most people, and the diagonal
 *      arrow is the convention for leaving the site. He was told so and asked for up anyway, twice.
 *   2. The name says where the press goes. It is the platform the record is published on
 *      ("Coursera"), never the issuer printed on the card ("Adobe", "Packt"), because naming the
 *      issuer would promise a page the control never opens.
 *   3. A record with no provider page renders no control. Not a square that goes nowhere.
 *
 * The address is never composed from the platform name: it is `enrollmentUrl`, read from the
 * record's own shard, because the catalogue index is a listing projection that drops the field.
 * These assertions are source-level on purpose - the behaviour itself is exercised against a live
 * page, and what a later edit breaks first is the shape of the code.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'js', 'catalog-store.js'), 'utf8');

test('the button carries no arrow, and the words come from the card kind', () => {
  assert.doesNotMatch(source, /hyt-card-primary-arrow/, 'the arrow element is back on the wide button');
  assert.doesNotMatch(source, /PROVIDER_LABELS = \{[^}]*u2191[^}]*\}/, 'an arrow is back in the button words');
  // the row itself builds no arrow: its words are the table's, and the table carries none
  const row = /const kindWord = isCourse[\s\S]{0,3000}?\}\)\(\)\}/.exec(source);
  assert.ok(row, 'the provider button row is gone');
  assert.doesNotMatch(row[0], /u2191|u2197|\u2191|\u2197/, 'an arrow is back in the provider button row');
  assert.match(source, /const PROVIDER_LABELS = \{ course: 'Visit the course', internship: 'Visit the internship', job: 'Visit the job' \};/,
    'the button words are no longer one table by card kind');
  assert.match(source, /function providerLabel\(kind\)/, 'the label is no longer a function of the kind');
  // the label and the accessible name read the same table, so they cannot disagree
  assert.match(source, /function providerLinkName\(kind, platformName\)[\s\S]{0,200}providerLabel\(kind\)/);
  // no card type is left out: the row builds its words for every kind, not only courses
  assert.match(source, /const kindWord = isCourse \? 'course' : \(isJob \? 'job' : 'internship'\);/);
});

test('the address is read from the record, never composed from the platform name', () => {
  assert.match(source, /shard\.load\(key\)/, 'the control no longer resolves its address from the record shard');
  assert.match(source, /PROVIDER_PAGES\.set\(key, pending\)/, 'the per-id cache is gone; a card pressed twice fetches twice');
  assert.doesNotMatch(source, /'https:\/\/'?\s*\+\s*(item\.)?platform/, 'the address is being built from the platform name');
});

test('a record with no provider page renders no control', () => {
  assert.match(source, /if \(!url\) \{[\s\S]{0,220}node\.remove\(\);/, 'the no-address branch no longer removes the control');
  assert.match(source, /return `<a hidden data-provider-of="\$\{escapeHtml\(item\.id\)\}"/,
    'the button no longer starts hidden, so a card would flash a wide button that goes nowhere');
  // the square is the way back into the record, so the card is never left without one
  assert.match(source, /class="hyt-card-icon-btn hyt-card-info hyt-card-info--icon" title="Open the details page"/,
    'the info control no longer opens our own record');
});
