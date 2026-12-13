'use strict';
/* A registry that lists records by id is read with a Map keyed by that id, and a second record for
   one id does not merge: the last one wins and the first stops existing. course-corrections held two
   records for course-mslearn-ai-01, the copy check kept the language one, the page-checked title was
   never applied to the mirrors, and COPY-DRIFT went red on a row nobody had touched. These hold the
   rule and the files that read them to it. */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { test } = require('node:test');

const ROOT = path.join(__dirname, '..');
const ids = require(path.join(ROOT, 'backend/lib/registry-ids.js'));

const read = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));

test('no registry the seed reads lists the same id twice', () => {
  const problems = ids.allDuplicates(ROOT);
  assert.deepStrictEqual(problems, [], problems.join('\n'));
});

test('a second record for one id is named, with both records', () => {
  const doc = read('database/registry/course-corrections.json');
  const first = doc.corrections[0];
  doc.corrections.push(Object.assign({}, first));
  const lines = ids.duplicatesInDocument('course-corrections.json', doc);
  assert.ok(lines.length >= 2, 'the id line and the two records are printed');
  assert.ok(lines[0].includes(String(first.id)), 'the duplicated id is named');
  assert.ok(lines[0].includes('appears 2 times'), 'and how many records carry it');
  assert.ok(lines.some((line) => line.includes('first ')), 'the first record is shown');
  assert.ok(lines.some((line) => line.includes('second:')), 'and the second');
});

test('a clean document has no duplicate lines', () => {
  const doc = read('database/registry/course-corrections.json');
  assert.deepStrictEqual(ids.duplicatesInDocument('course-corrections.json', doc), []);
});

test('two different containers in one file are checked apart, not against each other', () => {
  /* a posting can sit in rows and its redirect in repointed; that is not a duplicate */
  const entries = ids.entriesForFile('closed-postings.json');
  assert.ok(entries.length >= 2, 'closed-postings has two id-keyed containers');
  const doc = read('database/registry/closed-postings.json');
  assert.deepStrictEqual(ids.duplicatesInDocument('closed-postings.json', doc), []);
});

test('a root that does not exist reads as nothing to report, not a crash', () => {
  assert.deepStrictEqual(ids.allDuplicates(path.join(ROOT, 'tests/fixtures/does-not-exist')), []);
});
