'use strict';
/*
 * A correction the document decides has to reach every copy of the catalogue, not only the database.
 *
 * backend/seed/seed.js applied course-corrections.json to the rows it wrote; backend/lib/catalogue-copies.js
 * read the same document only for its `removed` list. So on 25 December, where a provider's own text
 * had changed under a correction, the database held the correction and both copies held the provider's
 * text, and the export refused to write rather than leave one copy behind. The rule is one function
 * now (backend/lib/course-corrections.js) and these tests hold both call sites to it, rather than
 * asserting the same thing twice in two shapes.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { applyCorrections, correctionsById } = require('../../backend/lib/course-corrections');
const { writeCatalogueCopies, copyDisagreements, describeDisagreements } = require('../../backend/lib/catalogue-copies');

const workspace = () => fs.mkdtempSync(path.join(os.tmpdir(), 'corrections-copies-'));

function correctionsFile(root, doc) {
  const dir = path.join(root, 'database', 'registry');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'course-corrections.json');
  fs.writeFileSync(file, JSON.stringify(doc), 'utf8');
  return file;
}

test('the rule applies a description the document decides, including an empty one', () => {
  const byId = correctionsById({ corrections: [{ id: 'a', description: 'decided' }, { id: 'b', description: '' }] });
  const { rows, applied } = applyCorrections([{ id: 'a', description: 'provider text' }, { id: 'b', description: 'provider text' }], byId);
  assert.deepStrictEqual(rows.map((row) => row.description), ['decided', ''], 'an empty description is a decision, not a missing field');
  assert.deepStrictEqual(applied, ['a', 'b']);
});

test('the copies a run writes carry the correction, so the database and the copies agree', () => {
  const root = workspace();
  const corrections = correctionsFile(root, {
    corrections: [{ id: 'a', description: 'decided by a person who read it back from the course page' }],
    removed: [],
  });
  const rows = [
    { id: 'a', title: 'A', description: 'provider text', enrollmentUrl: 'https://example.edu/a' },
    { id: 'b', title: 'B', description: 'its own text', enrollmentUrl: 'https://example.edu/b' },
  ];
  const one = path.join(root, 'copy-one.json');
  const two = path.join(root, 'copy-two.json');
  writeCatalogueCopies(rows, { root, corrections, copies: [{ path: one }, { path: two }] });
  for (const file of [one, two]) {
    const written = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.strictEqual(written.find((row) => row.id === 'a').description, 'decided by a person who read it back from the course page', `${path.basename(file)} carries the correction`);
  }
});

test('a copy that disagrees with the database is reported with the three texts, not only the id', () => {
  const problems = copyDisagreements(
    [{ id: 'a', description: 'what the database built' }],
    { descriptions: new Map([['a', 'what the document says']]), copies: [] },
  );
  assert.deepStrictEqual(problems, [], 'no copy to compare against is not a disagreement');
  const lines = describeDisagreements([{ file: 'copy.json', extra: [], missing: [], drifted: [{ id: 'a', corrections: 'what the document says', database: 'what the database built', copy: 'what the copy holds' }] }]).join('\n');
  assert.match(lines, /a: the document says "what the document says"/);
  assert.match(lines, /the database built "what the database built"/);
  assert.match(lines, /the copy holds "what the copy holds"/);
  const none = describeDisagreements([{ file: 'copy.json', extra: [], missing: [], drifted: [{ id: 'b', corrections: null, database: 'x', copy: 'y' }] }]).join('\n');
  assert.match(none, /b: the document states nothing for it/, '"no entry" is a fact about the document, not a comparison with nothing');
});
