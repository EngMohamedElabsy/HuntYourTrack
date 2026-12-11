'use strict';
/**
 * The Arabic-language editions are a list, not a footnote.
 *
 *   node --test tests/arabic-editions.test.js      (and `npm test` runs it)
 *
 * frontend/data/courses-arabic.json holds 1,757 rows collected in Arabic, and they are kept out of
 * the catalogue on purpose: the catalogue would otherwise carry a second copy of every subject in
 * another language. That decision is about the default pool. It was never a decision that nobody
 * could see them, and until now nobody could: no page listed them, search never returned one, the
 * API had no row for one, and details.html answered "that record is not in the catalog".
 *
 * So the site gains exactly one way in - courses.html?edition=ar - and this test pins the three
 * things that keep it honest:
 *   1. the default pool does not change by a row: the catalogue plus the hand-added rows, and the
 *      edition loader is only reached from the ?edition=ar branch;
 *   2. the edition view states its own count and its own meaning, and names the catalogue's figure
 *      as a thing its rows are not counted in;
 *   3. the home strip's Arabic figure is a link to that view - a count a reader cannot click is a
 *      promise the site does not keep.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const json = (rel) => JSON.parse(read(rel));

test('the editions are their own list, and counts.json says so in the same arithmetic', () => {
  const catalogue = json('frontend/data/courses-catalog.json');
  const editions = json('frontend/data/courses-arabic.json');
  const counts = json('frontend/data/counts.json');
  assert.ok(editions.every((row) => row.compact === true), 'every edition is a compact row');
  const catalogueIds = new Set(catalogue.map((row) => String(row.id)));
  assert.strictEqual(editions.filter((row) => catalogueIds.has(String(row.id))).length, 0, 'no edition is also a catalogue row');
  assert.strictEqual(counts.localisations, editions.length, "counts.json's localisations is this file's length");
  assert.strictEqual(counts.coursesWithLocalisations, counts.courses + counts.localisations, 'the two totals add up, and neither hides the other');
});

test('the default pool is the catalogue plus the hand-added rows, and nothing else', () => {
  const store = read('frontend/js/catalog-store.js');
  assert.match(store, /loadEditionCourses/, 'the store exposes the edition loader');
  assert.match(store, /editionView\(\)/, 'the store says which list it is holding');
  // the default build path must not reach the edition loader
  const defaultPath = store.slice(store.indexOf('_coursesCache = handAddedCourses.length'), store.indexOf('_catalogueLoaded = true;'));
  assert.ok(!/loadEditionCourses/.test(defaultPath), 'the default pool never becomes the editions');
  const page = read('frontend/pages/courses.html');
  const branch = page.slice(page.indexOf("if (edition === 'ar')"), page.indexOf('} else {', page.indexOf("if (edition === 'ar')")));
  assert.match(branch, /loadEditionCourses\('ar'\)/, 'the page loads the editions only in the ?edition=ar branch');
});

test('the edition view states its own count and its own meaning', () => {
  const page = read('frontend/pages/courses.html');
  assert.match(page, /countOf\(total, 'Arabic-language course', 'Arabic-language courses'\)/, 'the count line names the list it counts');
  assert.match(page, /not counted in/, "the line says the editions are not counted in the catalogue's figure");
  assert.match(page, /These are not translations of catalogue rows/, 'the note says what the rows are');
  assert.match(page, /courses\.html\?edition=ar|href="courses\.html"/, 'the view offers the way back to the catalogue');
  // a card here opens the provider, not a details page that does not exist
  assert.match(page, /Each card opens the provider/, 'the subtitle stops promising a details page');
});

test('the Arabic catalogue is never called an edition, a localisation or a translation', () => {
  // the wrong word is what let 1,757 rows from Almentor, Edraak and Rwaq sit behind a count nobody
  // could click. The rows are not translations: 1,731 of them come from providers the English
  // catalogue does not carry at all. So the word goes, on every public surface, and it stays gone.
  const surfaces = ['frontend/pages/courses.html', 'frontend/js/catalog-store.js', 'frontend/js/galaxy.js', 'frontend/index.html'];
  const offenders = [];
  for (const file of surfaces) {
    // the JSON key names keep their spelling (`localisations`, `coursesWithLocalisations`); what
    // is forbidden is the word used to describe the rows
    const text = read(file).replace(/coursesWithLocalisations/g, '').replace(/localisations/g, '');
    for (const pattern of [/Arabic editions/i, /Arabic localizations?/i, /localisation/i]) {
      if (pattern.test(text)) offenders.push(`${file} still says ${pattern}`);
    }
  }
  assert.deepStrictEqual(offenders, [], 'the Arabic catalogue is still described as editions or localisations:\n' + offenders.join('\n'));
});

test('the empty-faculty bucket says what it holds', () => {
  const page = read('frontend/pages/courses.html');
  assert.match(page, /'No faculty recorded'/, "the bucket is labelled for what it counts");
  assert.ok(!/Arabic editions or no faculty/.test(page), 'and no longer claims to hold the Arabic editions, which are not in its pool');
});

test('the home strip makes the Arabic figure a link', () => {
  const home = read('frontend/index.html');
  assert.match(home, /<a href="pages\/courses\.html\?edition=ar"[^>]*>[^<]*<b data-count="arabic">&mdash;<\/b> Arabic-language courses<\/a>/,
    'the 1,757 on the home strip is the way in, not a number with nothing behind it');
});
