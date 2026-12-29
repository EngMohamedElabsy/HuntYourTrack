'use strict';
/*
 * The order for a description: a correction, then the course's own page, then what the row holds.
 *
 * course-eng-civil-01 on 25 December carried the curated summary "Foundational civil and structural
 * engineering mechanics covering stress, strain, trusses, and material behavior." while
 * database/registry/course-enrichment.json still recorded the paragraph MIT's own page publishes. The
 * merge had kept the curated record, and the enrichment applier only filled EMPTY fields, so the page's
 * text never got in and the two documents disagreed.
 *
 * The decision: the page's own text wins over a curated summary, because a summary is our words and
 * the page is the course's; a correction wins over both, because it is a decision a person made. These
 * tests hold that order and the three cases around it.
 */
const test = require('node:test');
const assert = require('node:assert');

const { applyEnrichment, applyToRows } = require('../../backend/lib/course-enrichment');

const pageFact = { id: 'course-eng-civil-01', fields: { description: { value: 'This subject provides an introduction to the mechanics of materials and structures.', url: 'https://ocw.mit.edu/x' } } };

test('a curated summary gives way to the page the document records', () => {
  const row = { id: 'course-eng-civil-01', description: 'Foundational civil and structural engineering mechanics covering stress, strain, trusses, and material behavior.', descriptionSource: 'excerpt' };
  const out = applyEnrichment(row, pageFact);
  assert.strictEqual(out.row.description, pageFact.fields.description.value, 'the page text wins');
  assert.deepStrictEqual(out.applied, ['description']);
});

test('a correction wins over the page, because it is a decision', () => {
  const row = { id: 'course-eng-civil-01', description: 'The sentence a person decided on.', descriptionSource: 'page' };
  const out = applyEnrichment(row, pageFact, { decided: new Set(['course-eng-civil-01']) });
  assert.strictEqual(out.row.description, 'The sentence a person decided on.', 'a decided row is left alone');
  assert.deepStrictEqual(out.applied, []);
});

test('a row that already carries the page text is not rewritten', () => {
  const row = { id: 'course-eng-civil-01', description: pageFact.fields.description.value, descriptionSource: 'page' };
  assert.deepStrictEqual(applyEnrichment(row, pageFact).applied, [], 'nothing to apply');
});

test('an empty description is still filled, and other fields still never overwrite', () => {
  const entry = { id: 'x', fields: { description: { value: 'A page paragraph.' }, level: { value: 'Intermediate' } } };
  const empty = applyEnrichment({ id: 'x', description: '', level: '' }, entry);
  assert.strictEqual(empty.row.description, 'A page paragraph.');
  assert.strictEqual(empty.row.level, 'Intermediate');
  const held = applyEnrichment({ id: 'x', description: 'A summary.', level: 'Beginner' }, entry);
  assert.strictEqual(held.row.description, 'A page paragraph.', 'the page wins for a description');
  assert.strictEqual(held.row.level, 'Beginner', 'and nothing else is overwritten');
});

test('applyToRows carries the decided set through to the rows', () => {
  const rows = [
    { id: 'a', description: 'A curated summary.' },
    { id: 'b', description: 'Another curated summary.' },
  ];
  const doc = { coursesWithFacts: [{ id: 'a', fields: { description: { value: 'Page A.' } } }, { id: 'b', fields: { description: { value: 'Page B.' } } }] };
  applyToRows(rows, doc, { decided: new Set(['b']) });
  assert.strictEqual(rows[0].description, 'Page A.', 'the page wins where nothing decided');
  assert.strictEqual(rows[1].description, 'Another curated summary.', 'the decided row keeps its text');
});
