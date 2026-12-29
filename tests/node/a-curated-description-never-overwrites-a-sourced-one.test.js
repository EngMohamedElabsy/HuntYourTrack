'use strict';
/* The rule, held where it is applied: a curated summary must not overwrite the text a course's own
   page publishes, and must still be the text of a row the source left blank. A correction outranks
   both. Written after the export refused to write the catalogue on 28 December because the registry
   copy held the curated summary for course-eng-civil-01 and the database held the sourced text. */
const test = require('node:test');
const assert = require('node:assert');
const { descriptionFor } = require('../../backend/lib/curated-descriptions');

test('the sourced text wins over a curated summary', () => {
  const kept = { id: 'course-eng-civil-01', description: 'Foundational civil and structural engineering mechanics covering stress, strain, trusses, and material behavior.' };
  const incoming = { id: 'course-eng-civil-01', description: 'This subject provides an introduction to the mechanics of materials and structures.' };
  assert.strictEqual(descriptionFor(kept, incoming, { curated: true }), incoming.description);
});

test('a summary is the only text when the source gave none', () => {
  const kept = { id: 'course-ai-02', description: 'A summary written by hand.' };
  assert.strictEqual(descriptionFor(kept, { id: 'course-ai-02', description: '' }, { curated: true }), kept.description);
  assert.strictEqual(descriptionFor(kept, { id: 'course-ai-02' }, { curated: true }), kept.description);
});

test('a correction outranks both', () => {
  const kept = { id: 'course-web-01', description: 'The corrected text.' };
  const incoming = { id: 'course-web-01', description: 'Whatever the page says today.' };
  assert.strictEqual(descriptionFor(kept, incoming, { curated: true, decided: true }), kept.description);
});

test('a row the curated table does not own is left to the merge', () => {
  const kept = { id: 'coursera-abc', description: 'as it was' };
  assert.strictEqual(descriptionFor(kept, { id: 'coursera-abc', description: 'new' }, { curated: false }), 'as it was');
});
