'use strict';
/* frontend/js/opportunities.js defined syncFromBackend twice inside OpportunitiesManager. The
 * second definition wins in a class body, so the first - the one with the server-mode branch that
 * merges the approved employer postings - never ran. When the page's read of
 * /api/v1/opportunities fell back to the shipped snapshot, the approved postings were not in the
 * list at all: measured at 1440 and 375 with that request blocked, 332 rows and the posting absent,
 * while the same page unblocked showed 333 with the posting first.
 *
 * This is a source test because the page runs in a browser: it holds the shape (one definition, and
 * it is the one carrying the server branch) and the walk in the report holds the behaviour.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const SOURCE = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'js', 'opportunities.js'), 'utf8');

function syncFromBackendBody() {
  const start = SOURCE.indexOf('async syncFromBackend()');
  assert.ok(start > -1, 'the file still has a syncFromBackend');
  const next = SOURCE.indexOf('\n    async ', start + 10);
  const nextMethod = next === -1 ? SOURCE.length : next;
  return SOURCE.slice(start, nextMethod);
}

test('the class defines syncFromBackend once', () => {
  const definitions = SOURCE.match(/async syncFromBackend\(\)/g) || [];
  assert.strictEqual(definitions.length, 1,
    `${definitions.length} definitions of syncFromBackend: a second one shadows the first, and the code in it never runs`);
});

test('the one definition reads the approved postings from the server', () => {
  const body = syncFromBackendBody();
  assert.match(body, /window\.HYT_SERVER && window\.HYT_SERVER\.on\(\)/,
    'the surviving method keeps the server-mode branch');
  assert.match(body, /opportunities\.list\(\)/, 'and it asks the server for the list');
  assert.match(body, /fromServer\.concat\(incoming\)/,
    'the postings lead the list, they are not appended behind the catalogue');
  assert.ok(!/incoming\.push\(row\)/.test(body), 'nothing pushes an employer row onto the end');
});
