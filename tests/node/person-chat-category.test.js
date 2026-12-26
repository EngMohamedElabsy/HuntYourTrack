/* What the Message button on a person's page files.
 *
 * The button used to write category 'student_peer' whatever the reader's role, so an employer or an
 * admin who messaged somebody from a person page created a conversation the panel then drew as a
 * student-to-student one. The category now comes from the pair of roles, and a pair with no
 * legitimate conversation gets no button at all.
 *
 * Source shape, like the rest of this family: person.js is one module that builds the DOM, and the
 * map is the decision. The pairs that exist are the ones message_threads' enum can hold.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const SOURCE = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'js', 'person.js'), 'utf8');

function mapBody() {
  const start = SOURCE.indexOf('var CHAT_CATEGORY = {');
  assert.ok(start > 0, 'the pair map exists');
  const end = SOURCE.indexOf('};', start);
  return SOURCE.slice(start, end);
}

test('each pair of roles files the category that conversation actually is', () => {
  const body = mapBody();
  const pairs = [
    ["'student:student'", 'student_peer'],
    ["'student:employer'", 'student_employer'],
    ["'employer:student'", 'student_employer'],
    ["'student:admin'", 'student_admin'],
    ["'admin:student'", 'support'],
    ["'employer:admin'", 'employer_admin'],
    ["'admin:employer'", 'support'],
    ["'provider:admin'", 'provider_admin'],
    ["'admin:provider'", 'support']
  ];
  pairs.forEach(([key, category]) => {
    assert.match(body, new RegExp(key.replace(/[:']/g, '\\$&') + "\\s*:\\s*'" + category + "'"), key + ' is ' + category);
  });
});

test('a pair with no category is refused rather than filed under the nearest one', () => {
  const body = mapBody();
  ['employer:employer', 'employer:provider', 'student:provider', 'provider:provider', 'admin:admin'].forEach((pair) => {
    assert.ok(body.indexOf("'" + pair + "'") === -1, pair + ' has no category, so it must not be in the map');
  });
  assert.match(SOURCE, /Messages are not available between these two account types\./, 'and the page says so where the button would have been');
});

test('the button asks the map, and the request carries what the map answered', () => {
  assert.match(SOURCE, /var category = chatCategory\(viewerRole\(\), String\(person\.role \|\| 'student'\)\.toLowerCase\(\)\)/, 'the pair is read from both roles');
  assert.match(SOURCE, /if \(category\) \{/, 'no category, no button');
  assert.match(SOURCE, /openChat\(person, message, category\)/, 'the conversation is opened with that category');
  assert.match(SOURCE, /category: category \|\| 'student_peer'/, 'and the request sends it');
});
