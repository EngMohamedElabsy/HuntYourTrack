'use strict';
/**
 * The verify path must take its timestamp from the database clock, not from the
 * process clock.
 *
 * The completion_verifications write goes through the legacy pool, which is not
 * pinned to a timezone. mysql2 formats a JS Date in the Node process's zone, so on
 * a host that is not UTC a row written that way holds a wall clock that every
 * reader (the pinned pool, and CURRENT_TIMESTAMP columns next to it) interprets as
 * UTC. The same row then reports verified_at two hours after its own created_at,
 * and a late-night verification lands on tomorrow's date.
 *
 * NOW() uses the MySQL session zone, the same clock CURRENT_TIMESTAMP fills
 * created_at from, so the two columns of one row cannot disagree whatever zone the
 * Node process runs in. This is a static check on the statement, not a database
 * test: it needs no MySQL, and it fails at the moment someone reaches for a Date.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const CONTROLLER = path.join(__dirname, '..', '..', 'backend', 'controllers', 'courses.controller.js');

function verifyInsert() {
  const source = fs.readFileSync(CONTROLLER, 'utf8');
  const start = source.indexOf('INSERT INTO completion_verifications');
  assert.ok(start > -1, 'the verify insert is gone; update this test with it');
  const end = source.indexOf(');', source.indexOf('verified_at = VALUES(verified_at)', start));
  assert.ok(end > start, 'could not read the whole verify statement');
  return source.slice(start, end);
}

test('verified_at is written from the database clock', () => {
  const statement = verifyInsert();
  assert.match(statement, /verified_at\)\s*\n?\s*VALUES \([^)]*IF\(\?\s*=\s*'verified',\s*NOW\(\),\s*NULL\)\)/,
    'verified_at must be IF(? = \'verified\', NOW(), NULL), so the row uses the database clock');
  assert.doesNotMatch(statement, /new Date\(|Date\.now\(|toISOString\(/,
    'the verify insert must not build a timestamp in this process');
});

test('a rejected verification stores no timestamp', () => {
  const statement = verifyInsert();
  assert.match(statement, /IF\(\?\s*=\s*'verified',\s*NOW\(\),\s*NULL\)/,
    'a rejected row keeps verified_at NULL; only a verified row gets a time');
});
