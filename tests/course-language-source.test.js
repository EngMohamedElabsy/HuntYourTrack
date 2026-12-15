'use strict';
/*
 * A course says the language its own source states, and a title never decides it.
 *
 * 173 rows carried "English" while their own source named another language: Coursera's page says
 * "Taught in Spanish" under a Spanish title, MIT's own course record says "conducted entirely in
 * French", a German conservatory's page is written in German, and so on. English was the one value
 * the harvest wrote when nothing stated otherwise. The correction goes through
 * database/registry/course-corrections.json, keyed by id, because the catalogue file is generated
 * and a hand edit there is lost on the next harvest.
 *
 * tests/fixtures/source-stated-languages.json records each corrected row with the page it was read
 * from. This guard fails when a row goes back to a language the source does not state (the
 * catalogue is regenerated without the correction, or the correction is dropped).
 *
 * The rule for MIT language courses, decided by the owner on 15 Dec 2026: where MIT's record
 * plainly says the class is conducted or taught in a language, the row says that language (22
 * rows). Where the record hedges, the row stays English and the hedge is recorded
 * (tests/fixtures/source-hedged-english.json: Spanish I, "conducted in Spanish as much as possible,
 * but English is used where necessary"). Where the record says nothing, the row is left alone:
 * Portuguese Advanced Conversation and Composition and Accelerated Introductory Portuguese for
 * Spanish Speakers are English here because their record states no language, NOT because they are
 * known to be taught in English. A title naming a language never decides it, so there is no title rule.
 *
 * KNOWN GAP, written down on purpose. Two sets of rows were NOT judged by a teaching-language
 * statement and still say English:
 *   - about 114 non-Coursera university and programme pages (French, Spanish, Portuguese, Dutch,
 *     German and Swedish pages whose descriptions are in that language: UNIP, UniSul, Hasselt,
 *     Radboud, Marrakech, Instituto Cervantes, Domestika and similar). A page written in a language
 *     is weaker evidence than a provider stating the teaching language, and some of those
 *     programmes may be taught in English on a local-language page, so each needs its own read.
 *   - MIT OpenCourseWare rows whose record was not read: only the 71 MIT rows whose title or
 *     description names a language were read, not the other MIT rows.
 * Also unresolved: 2 Coursera rows whose "Taught in" line says English over Italian/Spanish
 * content, 3 Coursera rows with no "Taught in" line, Goethe "Master German through play",
 * UIMP "Lengua y Cultura Espanolas", and the two SLU Finland excursions (taught in two languages).
 * Counting them here means the next person finds the gap instead of assuming it is closed.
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

const hedged = read('tests/fixtures/source-hedged-english.json');

/** MIT rows left English because the record states no language at all (not because it states English) */
const MIT_RECORD_SILENT = {
  'course-massachusetts-institute--ad32da': 'Portuguese Advanced Conversation and Composition',
  'course-massachusetts-institute--4d24f6': 'Accelerated Introductory Portuguese for Spanish Speakers',
};

test('every row whose source states a language carries it, in the catalogue and in the corrections', () => {
  const ids = Object.keys(stated);
  assert.ok(ids.length >= 173, `the fixture lost rows: ${ids.length}`);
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

test('MIT: Portuguese I and II follow their record, and the rows it does not settle stay English', () => {
  for (const id of ['course-massachusetts-institute--f8ea10', 'course-massachusetts-institute--6adbf1']) {
    assert.strictEqual(catalogue.get(id).language, 'Portuguese', catalogue.get(id).title);
    assert.ok(stated[id], `${id} is missing from the source-stated set`);
  }
  for (const [id, title] of Object.entries(MIT_RECORD_SILENT)) {
    const row = catalogue.get(id);
    assert.strictEqual(row.title, title);
    assert.strictEqual(row.language, 'English', `${title}: MIT's record states no language, so the row keeps English`);
    assert.ok(!stated[id], `${title} is not in the source-stated set`);
  }
});

test('a hedged MIT record keeps English and the hedge stays written down', () => {
  const ids = Object.keys(hedged);
  assert.ok(ids.length >= 1);
  for (const id of ids) {
    assert.strictEqual(catalogue.get(id).language, 'English', catalogue.get(id).title);
    const fix = corrections.get(id);
    assert.ok(fix && fix.language === 'English', `${id}: the hedge has no correction entry recording it`);
    assert.ok(String(fix.evidence).includes(hedged[id].quote), `${id}: evidence lost the hedge`);
    assert.ok(!stated[id], `${id}: a hedged row is not a stated-language row`);
  }
});

test('no correction here was decided by a title alone', () => {
  for (const id of Object.keys(stated)) {
    const evidence = String(corrections.get(id).evidence || '');
    assert.ok(/https:\/\//.test(evidence), `${id}: evidence names no page`);
    assert.ok(!/inferred from the title only/i.test(evidence), id);
  }
});
