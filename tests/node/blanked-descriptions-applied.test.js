/* A blank in the registry is applied to the row, and the text it removed is still readable.
 *
 * database/registry/blanked-descriptions.json names the rows whose description must not print - a
 * placeholder the provider never filled, a description that is the course's own title, a fragment of
 * that title - and keeps the text that was there. Nothing in the pipeline read it until the seed did,
 * so a run wrote the provider's text back and the stub guard had nothing to say about a placeholder
 * that arrived with a recorded source.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { applyBlankedDescriptions } = require('../../backend/lib/blanked-descriptions');

const doc = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'database', 'registry', 'blanked-descriptions.json'), 'utf-8'));

test('the three rows decided on 23 December lose the line and keep the text in the registry', () => {
  const ids = [
    'coursera-f_a_cjJcEeyqTg639XCe4Q',
    'coursera-g_PaFkDoEe2G8Are2MuL1Q',
    'coursera-wkxy0z0sEe-9Ig7qA4dB5w',
  ];
  const rows = ids.map((id) => ({ id, title: 'x', description: 'the text a run would write', descriptionSource: 'coursera-api' }));
  const before = rows.map((row) => row.description);
  const { blanked } = applyBlankedDescriptions(rows, doc);
  assert.strictEqual(blanked, 3, 'each of the three carries text before the blank is applied');
  assert.deepStrictEqual(rows.map((row) => row.description), ['', '', ''], 'and nothing after');
  assert.deepStrictEqual(rows.map((row) => row.descriptionSource), [undefined, undefined, undefined],
    'a blank is not a sourced excerpt');
  for (const id of ids) {
    const entry = doc.rows.find((row) => row.id === id);
    assert.ok(entry, `${id} is in the registry`);
    assert.ok(String(entry.text || '').length > 0, 'and the text that was there is still readable');
    assert.ok(String(entry.pattern || '').length > 0, 'with the reason it was taken off the card');
  }
  assert.ok(before.every((text) => text.length > 0));
});

test('a row the registry does not name keeps its description', () => {
  const rows = [{ id: 'course-not-listed', description: 'a real description', descriptionSource: 'coursera-api' }];
  const { blanked } = applyBlankedDescriptions(rows, doc);
  assert.strictEqual(blanked, 0);
  assert.strictEqual(rows[0].description, 'a real description');
  assert.strictEqual(rows[0].descriptionSource, 'coursera-api');
});

test('the full text is blanked with the excerpt', () => {
  const id = doc.rows[0].id;
  const rows = [{ id, description: 'excerpt', description_full: 'the whole text' }];
  applyBlankedDescriptions(rows, doc);
  assert.strictEqual(rows[0].description, '');
  assert.strictEqual(rows[0].description_full, '');
});

test('the seed applies it where the row is written', () => {
  const seed = fs.readFileSync(path.join(__dirname, '..', '..', 'backend', 'seed', 'seed.js'), 'utf-8');
  assert.match(seed, /applyBlankedDescriptions\(courses, readBlankedDescriptions\(\)\)/,
    'the seed blanks the rows before it stores them, so every derived file inherits the blank');
});
