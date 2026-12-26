/* What the six Coursera rows should do, one rule at a time.
 *
 * The nightly failed on six rows the harvest wrote with descriptions under forty characters. Traced
 * to the live API on 23 December, they were four different things wearing one word: two titles, two
 * placeholders, and two sentences the provider actually published - one of them Japanese, which a
 * character count reads as a stub because a full sentence there is 24 code units.
 *
 * The rule now decides in this order: a description that repeats the title is not a description;
 * text whose provenance is recorded is prose; text with no source and under the minimum, counted in
 * code points, is a stub. Placeholders are blanked by name in course-corrections.json, where a
 * person can read the decision.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { isStubDescription, repeatsTitle, textLength, MIN_DESCRIPTION_CHARS } =
  require('../../backend/lib/description-minimum');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', '..', rel), 'utf-8');

test('a title is not a description, whole or as the first words of one', () => {
  assert.ok(repeatsTitle('Supply Chain Network Optimization', 'Supply Chain Network Optimization Using MILP on RStudio'),
    'the first words of the title are the title again');
  assert.ok(repeatsTitle('R Programming Capstone', 'R programming capstone'), 'case and a stop do not make it new');
  assert.ok(!repeatsTitle('Learn the fundamentals of cyber security', 'Cybersecurity Basics'),
    'a real description is not a title');
});

test('a sentence the provider published ships, and the count is in code points', () => {
  const japanese = '重要なアセットとコンプライアンス要件を特定する。';
  assert.ok(textLength(japanese) < MIN_DESCRIPTION_CHARS, 'in code points it is under the minimum');
  assert.ok(textLength(japanese) > String(japanese).length / 2, 'and in UTF-16 units it is not');
  assert.ok(!isStubDescription({ description: japanese, title: 'Cloud Next Generation Firewall のニーズを評価する', descriptionSource: 'coursera-api' }),
    'a Japanese sentence with its provenance recorded is prose, not a stub');
  /* This one is a conflict between two of the rules, and the title rule wins because it is the one
     that can be checked: the API's description for coursera-f_a_cjJcEeyqTg639XCe4Q is "Create user
     stories in Trello." and its title is "Create User Stories in Trello" - the same words with a
     full stop, so it is the title again and the card would print it twice. It is reported to the
     owner as such rather than silently shipped or silently dropped. */
  assert.ok(isStubDescription({ description: 'Create user stories in Trello.', title: 'Create User Stories in Trello', descriptionSource: 'coursera-api' }),
    'a description that is its own title is the title, provenance or not');
});

test('the harvest records where the description came from', () => {
  const harvest = read('scripts/ingestion/reverse-api-ingestion.js');
  assert.match(harvest, /descriptionSource: String\(item\.description \|\| ''\)\.trim\(\) \? 'coursera-api' : undefined/,
    'a Coursera row says the API is where its description was read');
});

test('the placeholders are blanked by name, in the document a person can read', () => {
  const doc = JSON.parse(read('database/registry/course-corrections.json'));
  const byId = new Map((doc.corrections || []).map((c) => [String(c.id), c]));
  for (const [id, why] of [
    ['coursera-a2asKeq9EemeQRI4Rr1Jpg', 'test fixture'],
    ['coursera-wkxy0z0sEe-9Ig7qA4dB5w', 'unfilled placeholder'],
    ['coursera-zLUyvUR4EeaDRhLb8lAaNw', 'names the course'],
  ]) {
    const entry = byId.get(id);
    assert.ok(entry, id + ' has a correction (' + why + ')');
    assert.strictEqual(entry.description, '', id + ' ships no description');
    assert.ok(String(entry.evidence || '').length > 40, id + ' records why, with the read that established it');
  }
  /* The loop that applies a correction used to live in seed.js, and this assertion used to grep that
     file for the line. On 25 December the rule moved into backend/lib/course-corrections.js so that
     the seed and the copies writer apply the same one, and seed.js now calls it at line 319 - so the
     assertion reads the rule where it lives. What it asserts has not changed: the test is on the KEY
     being present, not on the value being truthy, which is what makes "the document says this
     description is empty" a decision rather than a missing field. */
  assert.match(read('backend/lib/course-corrections.js'), /if \(fix\.description !== undefined\) row\.description = fix\.description;/,
    'a correction that says the description is empty is applied, not skipped as a missing field');
});
