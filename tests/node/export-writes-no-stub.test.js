/* A stub description never reaches a shipped copy, whichever producer wrote it.
 *
 * The harvest blanks a description under the minimum that records no source, and the export did not:
 * the same Coursera row left the harvest empty and arrived in frontend/data carrying a few characters
 * the source never meant, and the nightly's own guard failed on data the pipeline had just produced
 * (run 48, 22 December: six rows in all three copies). This holds the export to the harvest's rule.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { shippedDescription, MIN_DESCRIPTION_CHARS } = require('../../backend/lib/description-minimum');

test('a stub is written empty, a short sourced sentence is kept, a long description is kept', () => {
  assert.strictEqual(shippedDescription({ description: 'hao' }), '', 'a stub the source never meant is dropped');
  assert.strictEqual(shippedDescription({ description: 'Create user stories in Trello.' }), '',
    'a short description with no recorded source is a stub, however sentence-like it reads');
  assert.strictEqual(shippedDescription({ description: 'hao', descriptionSource: 'page' }), 'hao',
    'a short description with a recorded source is not a stub');
  assert.strictEqual(shippedDescription({ description: 'x'.repeat(MIN_DESCRIPTION_CHARS) }).length, MIN_DESCRIPTION_CHARS,
    'the minimum itself is long enough');
  assert.strictEqual(shippedDescription({ description: '' }), '', 'nothing stays nothing');
  assert.strictEqual(shippedDescription(null), '', 'a missing row is not an exception');
});

test('the export builds its card rows through that function', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'backend', 'lib', 'dataset-files.js'), 'utf-8');
  const at = src.indexOf('async function buildCardIndex');
  assert.ok(at !== -1, 'the card index builder is where this test looks');
  const block = src.slice(at, src.indexOf('async function buildProviders', at));
  assert.match(block, /shippedDescription\(\{ description: row\.description, descriptionSource: row\.description_source \}\)/,
    'the description a card carries goes through the one rule');
  assert.ok(!/put\('description', row\.description\)/.test(block), 'and not straight from the column');
});
