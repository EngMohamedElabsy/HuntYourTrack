'use strict';
/*
 * Every file in frontend/data has a producer named, and says where that producer runs.
 *
 * The table this holds lives in backend/lib/data-pipeline.js. It was silent about thirteen shipped
 * files - a table that is silent about a file reads as complete, and the console listed them under
 * "no producer recorded" while nothing failed. Then frontend/data/provider-mix.json, which had a
 * writer and no step, froze at the file sizes of the day it was last built: the providers page
 * claimed 318 internships and 2,480 jobs while the files held 301 and 2,266.
 *
 * So each row answers two questions, not one: what writes this file, and where does that writer run.
 * "The nightly" is an answer; so is "by hand when a mark changes, and CI runs --check", which is how
 * a file written by a person is held to something. What is not an answer is silence.
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const { provenanceRows } = require('../../backend/lib/data-pipeline');

const rows = provenanceRows(ROOT).rows;

test('the table reads the shipped directory rather than a list of its own', () => {
  assert.ok(rows.length > 40, `the table should cover the shipped directory, and it read ${rows.length} entries`);
});

test('every shipped file has a producer named', () => {
  const undeclared = rows.filter((row) => !row.declared);
  assert.deepStrictEqual(undeclared.map((row) => row.file), [],
    'a file in frontend/data with no entry in the provenance table cannot hide in a directory listing');
});

test('every entry says what writes the file and what it is built from', () => {
  for (const row of rows) {
    assert.ok(row.writer && String(row.writer).trim(), `${row.file} names no writer`);
    assert.ok(row.from && String(row.from).trim(), `${row.file} says nothing about what it is built from`);
  }
});

test('every entry says where its producer runs, and the ones that are not the nightly say why', () => {
  for (const row of rows) {
    const producer = String(row.producer || '');
    assert.ok(producer.trim(), `${row.file} does not say where its producer runs`);
    if (producer !== 'the nightly') {
      assert.ok(producer.length > 25, `${row.file} says "${producer}", which does not tell a reader where the file comes from`);
    }
  }
});

test('the file whose drift started this has a producer, and it is a step the nightly runs', () => {
  const mix = rows.find((row) => row.file === 'provider-mix.json');
  assert.ok(mix, 'provider-mix.json is in the table');
  assert.match(String(mix.writer), /provider-mix\.js/);
  assert.match(String(mix.producer), /rebuild-derived/);
});
