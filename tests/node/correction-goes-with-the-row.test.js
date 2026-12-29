'use strict';
/**
 * A per-row fix goes with the row it fixes.
 *
 * database/registry/course-corrections.json holds two lists that look alike and are not:
 *
 *   removed      the filter. The seed reads it (backend/seed/seed.js:192) and the catalogue writer
 *                reads it, so an id there is kept out of the catalogue and out of the database every
 *                night the fetch brings it back. A merged-away row must stay in this list forever,
 *                or the next harvest writes it into the catalogue and a student sees a duplicate of
 *                a card that is already there.
 *   corrections  a per-row fix - a language the source states, a description that is really a title.
 *                A fix keyed to an id no longer in the catalogue is a fact about a row nobody can
 *                see, and every check that walks the list reports it as "not in the catalogue",
 *                which reads as a typo and costs a run to interpret.
 *
 * So when a merge takes a row out, its correction goes and its removal stays.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { pruneCorrections } = require('../../scripts/ci/course-merges');

const doc = () => ({
  removed: [{ id: 'course-gone', removed: '2026-12-24', mergedInto: 'course-kept' }],
  corrections: [
    { id: 'course-gone', language: 'Portuguese', evidence: 'the record states Portuguese' },
    { id: 'course-kept', language: 'French', evidence: 'the record states French' },
  ],
});

test('the fix for a row a merge took out is dropped', () => {
  const { doc: next, pruned } = pruneCorrections(doc(), ['course-gone']);
  assert.deepStrictEqual(pruned, ['course-gone']);
  assert.deepStrictEqual(next.corrections.map((c) => c.id), ['course-kept'], 'the row that is still there keeps its fix');
});

test('the removal stays, because it is the filter and not a record', () => {
  const { doc: next } = pruneCorrections(doc(), ['course-gone']);
  assert.deepStrictEqual(next.removed.map((r) => r.id), ['course-gone'],
    'pruning `removed` would let the fetch write the row back and the seed insert it');
});

test('a night that merged nothing leaves the document untouched', () => {
  const before = doc();
  const { doc: next, pruned } = pruneCorrections(before, []);
  assert.strictEqual(next, before, 'no merge, no write');
  assert.deepStrictEqual(pruned, []);
});

test('a document with no corrections list is not an error', () => {
  const { doc: next, pruned } = pruneCorrections({ removed: [] }, ['x']);
  assert.deepStrictEqual(pruned, []);
  assert.deepStrictEqual(next, { removed: [] });
});

test('the merge pass writes the pruned document', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'ci', 'course-merges.js'), 'utf-8');
  assert.match(src, /pruneCorrections\(nextCorrections, applied\.removed\)/, 'the ids are the rows this run removed, not a sample');
  assert.match(src, /writeJson\(CORRECTIONS, nextCorrections\)/, 'and the pruned document is what gets written');
});
