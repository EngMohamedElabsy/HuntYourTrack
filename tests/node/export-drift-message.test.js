'use strict';
/**
 * What the export says when the rebuild and the file disagree.
 *
 *   node --test tests/export-drift-message.test.js      (and `npm test` runs it)
 *
 * CI printed `DRIFT opportunities.json: ` with nothing after the colon and failed the Data Path
 * job. The rebuild and the file parsed to the same document - one writer escapes an em dash as
 * \u2014 and the other leaves it literal - so every row compared equal, the message had nothing to
 * name, and a reader had no way to tell "the data moved" from "the same data, spelled differently".
 * Those are different findings and the check now says which one it found.
 */
const test = require('node:test');
const assert = require('node:assert');

const { explain } = require('../../scripts/export/frontend-data.js');

const doc = (title) => JSON.stringify([{ id: 'opp-1', title }], null, 2);

test('the same document written two ways says so, and names where the bytes part', () => {
  /* the two spellings of one document: the committed file escapes the em dash, the export writes it */
  const escaped = '[\n  {\n    "id": "opp-1",\n    "title": "NTI \\u2014 Summer"\n  }\n]';
  const literal = '[\n  {\n    "id": "opp-1",\n    "title": "NTI \u2014 Summer"\n  }\n]';
  assert.notStrictEqual(escaped, literal, 'the two spellings differ as bytes');
  const said = explain(escaped, literal);
  assert.match(said, /^the same data written differently/);
  assert.match(said, /first difference at character \d+/);
  /* and it never comes back empty, which is the fault this test exists for */
  assert.ok(said.length > 40);
});

test('data that actually moved names the row and the field', () => {
  const said = explain(doc('Summer internships'), doc('Winter internships'));
  assert.ok(!/^the same data written differently/.test(said), 'this is not a spelling difference');
  assert.match(said, /row 0/);
  assert.match(said, /title/);
});

test('a row that is only on one side is counted, not guessed at', () => {
  const said = explain(JSON.stringify([{ id: 'a' }, { id: 'b' }], null, 2), JSON.stringify([{ id: 'a' }], null, 2));
  assert.match(said, /rows: database 2, file 1/);
});
