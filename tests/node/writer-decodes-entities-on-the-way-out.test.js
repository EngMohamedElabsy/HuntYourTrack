'use strict';
/**
 * A value that arrives escaped is decoded where the copy is written.
 *
 * Run 61 passed steps 1-37 and stopped at step 38 on:
 *
 *   ENTITY-ENCODED database/registry/courses-catalog.json: coursera-fjrTaaiPEfGb0gr_5h0VHw carries
 *   3 entity-encoded sequence(s) in description (&rarr; &rarr; &rarr;)
 *
 * The feeds send HTML and this row arrived escaped, so the page - which escapes what it prints -
 * would have shown the visitor the entity instead of an arrow. The guard already shared its pattern
 * with backend/lib/display-text.js, so the two could not disagree about what an encoded sequence is;
 * what was missing was a writer that decoded one. It is the same shape as the announcement: a rule
 * held by the check and not by the thing that writes the file.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { writeCatalogueCopies } = require('../../backend/lib/catalogue-copies');
const { findEntities } = require('../../backend/lib/display-text');

const ROOT = require('../paths').ROOT;

function workspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'entity-writer-'));
  fs.mkdirSync(path.join(root, 'database', 'registry'), { recursive: true });
  fs.writeFileSync(path.join(root, 'database', 'registry', 'course-corrections.json'), JSON.stringify({ corrections: [], removed: [] }), 'utf8');
  return root;
}

test('the writer decodes an escaped description and names the row', () => {
  const root = workspace();
  const copy = path.join(root, 'database', 'registry', 'courses-catalog.json');
  const written = writeCatalogueCopies([
    { id: 'course-arrow', title: 'Arrows', description: 'Read the model &rarr; then the data &rarr; then the report, in that order every week.' },
    { id: 'course-plain', title: 'Plain', description: 'A description with no encoded sequence in it at all, long enough to be a sentence.' },
  ], { copies: [{ path: copy }], root, today: '2026-12-24' });

  assert.deepStrictEqual(written.decoded, ['course-arrow'], 'the row that carried the entity is named');
  const rows = new Map(JSON.parse(fs.readFileSync(copy, 'utf8')).map((row) => [row.id, row.description]));
  assert.strictEqual(rows.get('course-arrow'), 'Read the model → then the data → then the report, in that order every week.');
  assert.deepStrictEqual(findEntities(rows.get('course-arrow')), [], 'and the guard finds nothing left to refuse');
  assert.strictEqual(rows.get('course-plain'), 'A description with no encoded sequence in it at all, long enough to be a sentence.');
});

test('the writer decodes once, never until stable', () => {
  const root = workspace();
  const copy = path.join(root, 'database', 'registry', 'courses-catalog.json');
  writeCatalogueCopies([
    { id: 'course-double', title: 'Double', description: 'A row that says &amp;amp; on purpose, and carries enough words to survive the stub rule.' },
  ], { copies: [{ path: copy }], root, today: '2026-12-24' });
  const row = JSON.parse(fs.readFileSync(copy, 'utf8'))[0];
  assert.strictEqual(row.description, 'A row that says &amp; on purpose, and carries enough words to survive the stub rule.',
    'one pass: a second pass would invent a character the feed never sent');
});

test('the check and the writer read the same pattern', () => {
  const guard = fs.readFileSync(path.join(ROOT, 'scripts', 'ci', 'verify-data-counts.js'), 'utf8');
  assert.match(guard, /require\(path\.join\(root, 'backend', 'lib', 'display-text\.js'\)\)/, 'the check imports the decoder module');
  const writer = fs.readFileSync(path.join(ROOT, 'backend', 'lib', 'catalogue-copies.js'), 'utf8');
  assert.match(writer, /require\('\.\/display-text'\)/, 'and so does the writer, so neither holds a second copy of the pattern');
});
