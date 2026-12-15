'use strict';
/*
 * A course says the language its own source states, and a title never decides it.
 *
 * 151 rows carried "English" while their own source named another language: Coursera's page says
 * "Taught in Spanish" under a Spanish title, a German conservatory's page is written in German,
 * and so on. English was the one value the harvest wrote when nothing stated otherwise, and the
 * correction goes through database/registry/course-corrections.json, keyed by id, because the
 * catalogue file is generated and a hand edit there is lost on the next harvest.
 *
 * tests/fixtures/source-stated-languages.json records each corrected row with the page its
 * language was read from. This guard fails when a row goes back to a language the source does not
 * state (the catalogue is regenerated without the correction, or the correction is dropped), and
 * it holds the exception below, so the exception is written down rather than remembered.
 *
 * The exception: MIT's Portuguese rows are courses ABOUT Portuguese that the catalogue labels
 * English and that this guard keeps English. A title that names a language is not a statement that
 * the course is taught in it, which is why there is no title rule here, only a list of rows with
 * the page each language came from. Note for whoever reads this next: MIT's own course record for
 * Portuguese I and II says "Class is conducted entirely in Portuguese", which disagrees with the
 * English label. The label is held here because it was the owner's instruction, not because the
 * source confirms it; see the report that came with this guard before relying on it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));

const catalogue = new Map(read('frontend/data/courses-catalog.json').map((row) => [row.id, row]));
const corrections = new Map(read('database/registry/course-corrections.json').corrections.map((c) => [c.id, c]));
const stated = read('tests/fixtures/source-stated-languages.json');

const ENGLISH_COURSES_ABOUT_PORTUGUESE = {
  'course-massachusetts-institute--f8ea10': 'Portuguese I',
  'course-massachusetts-institute--6adbf1': 'Portuguese II',
  'course-massachusetts-institute--ad32da': 'Portuguese Advanced Conversation and Composition',
  'course-massachusetts-institute--4d24f6': 'Accelerated Introductory Portuguese for Spanish Speakers',
};

test('every row whose source states a language carries it, in the catalogue and in the corrections', () => {
  const ids = Object.keys(stated);
  assert.ok(ids.length >= 151, `the fixture lost rows: ${ids.length}`);
  const wrong = [];
  for (const id of ids) {
    const want = stated[id];
    const row = catalogue.get(id);
    const fix = corrections.get(id);
    if (!row) wrong.push(`${id}: not in the catalogue`);
    else if (row.language !== want.language) wrong.push(`${id}: catalogue says ${row.language}, ${want.source} states ${want.language}`);
    if (!fix) wrong.push(`${id}: no correction, so the next harvest writes English again`);
    else {
      if (fix.language !== want.language) wrong.push(`${id}: correction says ${fix.language}, source states ${want.language}`);
      if (!String(fix.evidence || '').includes(want.source)) wrong.push(`${id}: correction evidence does not name ${want.source}`);
    }
  }
  assert.deepStrictEqual(wrong, []);
});

test('the four MIT courses about Portuguese keep English and are not in the corrected set', () => {
  for (const [id, title] of Object.entries(ENGLISH_COURSES_ABOUT_PORTUGUESE)) {
    const row = catalogue.get(id);
    assert.ok(row, `${title} is missing from the catalogue`);
    assert.strictEqual(row.title, title);
    assert.strictEqual(row.language, 'English', `${title} must keep English`);
    assert.ok(!stated[id], `${title} must not be in the source-stated set`);
    const fix = corrections.get(id);
    assert.ok(!fix || !fix.language || fix.language === 'English', `${title} has a correction that changes its language`);
  }
});

test('no correction here was decided by a title alone', () => {
  for (const id of Object.keys(stated)) {
    const evidence = String(corrections.get(id).evidence || '');
    assert.ok(/https:\/\//.test(evidence), `${id}: evidence names no page`);
    assert.ok(!/inferred from the title only/i.test(evidence), id);
  }
});
