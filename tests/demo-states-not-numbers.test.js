'use strict';
/*
 * Three surfaces that printed a fact they did not have, and what they say now.
 *
 * 1. The details page for a posting an employer published in this browser. The store keeps the
 *    place as `region` and the publisher as `orgName`; the page reads the catalogue's names, so
 *    the posting was a title over an empty column - no place under the title, no fact tiles, and
 *    on a cold link ("Nothing open") because the catalogue had not been read and merged yet.
 * 2. The employer's Applicant Screening Matrix, which told a seat with one live posting "Nobody
 *    has applied to one of your postings yet" in a build that had read no applicant row. The tile
 *    above it already said it could not count them; the table now says it cannot show them.
 * 3. The student band's Completed Certificates tile, which carried a bare dash and no sentence,
 *    next to a tile that explains its own dash.
 *
 *   node --test tests/demo-states-not-numbers.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const DETAILS = read('frontend/pages/details.html');
const EMPLOYER = read('frontend/pages/employer.html');
const STUDENT = read('frontend/pages/student.html');

test('a hand-published posting resolves on a cold link', () => {
  assert.match(DETAILS, /const demoPostingById = \(wantedId\) => \{/, 'the page asks the demo store for the row');
  assert.match(DETAILS, /api\.postingById\(wantedId\)/, 'through the reader local-api.js already exposes');
  assert.match(DETAILS, /demoPostingById\(id\);/, 'and falls back to it when the catalogue has not been read');
});

test('the demo row is read under the store\'s own field names', () => {
  assert.match(DETAILS, /if \(item && item\.source === 'demo'\) \{/, 'normalised once, after the row is resolved');
  assert.match(DETAILS, /item\.location = item\.location \|\| item\.region \|\| '';/, 'the place comes from region');
});

test('a hand-published posting has facts to print, and no empty picture slot', () => {
  assert.match(DETAILS, /if \(item\.source === 'demo'\) \{[\s\S]*?\['Faculty'/, 'the tiles carry the faculty the employer chose, which the header does not print');
  assert.doesNotMatch(DETAILS, /\['Location', item\.region \|\| item\.location \|\| ''\]/, 'the card does not repeat the place the hero already prints');
  assert.match(DETAILS, /'Deadline', closeDate/, 'and the closing date');
  assert.doesNotMatch(DETAILS, /height: 175px; margin-bottom: 1\.15rem; background: var\(--color-muted\); display:flex/, 'the 175px grey placeholder is gone');
});

test('the applicants table says what it cannot show instead of claiming a zero', () => {
  assert.match(EMPLOYER, /\} else if \(applicantState\.preview\) \{/, 'the empty branch consults the preview flag');
  assert.match(EMPLOYER, /This preview has no server, so it cannot show the applications to your postings\. Nothing here says there are none\./,
    'and says what it cannot show, without implying nobody applied');
  const body = EMPLOYER.slice(EMPLOYER.indexOf('function renderApplicants()'), EMPLOYER.indexOf('function renderApplicants()') + 4000);
  const previewAt = body.indexOf('applicantState.preview');
  const nobodyAt = body.indexOf('Nobody has applied to one of your postings yet');
  assert.ok(previewAt > 0 && nobodyAt > previewAt, 'the preview branch is reached before the "nobody applied" sentence');
});

test('the certificates tile explains its own dash', () => {
  assert.match(STUDENT, /id="kpi-verified-note"/, 'the tile carries a note like the one beside it');
  assert.match(STUDENT, /Not counted in this build: a completion is recorded on the server, and this build has none\./,
    'the static build says why it has no number');
  assert.match(STUDENT, /None recorded yet\. Add a certificate on a course you finished, below, and it counts here\./,
    'a served build with nothing recorded says what would make one appear');
  assert.match(STUDENT, /Number\(value\) > 0\) \{ el\.textContent = ''; el\.hidden = true; return; \}/,
    'and a real number hides the note');
});
