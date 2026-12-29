/* A placeholder is refused whatever its provenance.
 *
 * The stub guard exempts a row that records where its description came from, because a short sentence
 * the provider published is not a fabrication. That exemption is right, and it opened a hole: a
 * placeholder arriving from the feed carries descriptionSource and clears the check, so the guard
 * reports the layer clean while the card prints "INSERT COURSE DESCRIPTION". This holds the short
 * exact list that closes it, and holds it to not firing on a real short description.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { placeholderReason } = require('../../backend/lib/placeholder-descriptions');

test('the strings a provider never meant to publish are placeholders', () => {
  for (const text of ['INSERT COURSE DESCRIPTION', 'insert course description.', '  Insert   Course Description  ', 'TBD', 'tba', 'Lorem ipsum dolor sit amet, consectetur adipiscing', 'coming soon', 'N/A']) {
    assert.ok(placeholderReason(text), `${JSON.stringify(text)} is a placeholder`);
  }
});

test('a short description the provider published is not one', () => {
  for (const text of [
    'Create user stories in Trello.',
    '重要なアセットとコンプライアンス要件を特定する。',
    'R Programming Capstone',
    'Supply Chain Network Optimization',
    'Learn the basics of project management in four weeks.',
  ]) {
    assert.strictEqual(placeholderReason(text), '', `${JSON.stringify(text)} is the provider's own text`);
  }
});

test('the guard refuses a placeholder before it looks at provenance', () => {
  const guard = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'ci', 'verify-data-counts.js'), 'utf-8');
  const at = guard.indexOf('const placeholder = placeholderReason(text);');
  const sourced = guard.indexOf('const sourced = String((row && row.descriptionSource) || \'\').trim();');
  assert.ok(at !== -1, 'the guard asks the placeholder list');
  assert.ok(sourced !== -1, 'and still reads provenance');
  assert.ok(at < sourced, 'it asks the placeholder list first, so a recorded source cannot clear one');
  assert.match(guard, /PLACEHOLDER-DESCRIPTION: /, 'and it names the rows and the string when it fires');
});

test('a row that is blanked by the registry never reaches the placeholder check', () => {
  // the two mechanisms are complementary: a blank prints no line, a refusal stops the run
  const doc = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'database', 'registry', 'blanked-descriptions.json'), 'utf-8'));
  const row = doc.rows.find((entry) => entry.id === 'coursera-wkxy0z0sEe-9Ig7qA4dB5w');
  assert.ok(row, 'the INSERT COURSE DESCRIPTION row is blanked by id');
  assert.ok(placeholderReason(row.text), 'and the string it carried is on the refusal list as well, so a run that writes it back stops');
});
