'use strict';
/**
 * The bell is written inside the message's own transaction, or it is not written at all.
 *
 * A message is three writes: the row, the thread's counter, and a notification for everyone who has
 * to be told. The first two were once three statements with no transaction around them, and a bell
 * that fails after its row is inserted is the same fault one table further on: the person is told
 * about a message that was never saved, or a message is saved and nobody is told.
 *
 * These cases hold the shape that makes the rollback possible - the notification insert rides the
 * connection the transaction opened, never the pool - and they hold the spec that forces the failure
 * to exist and to be wired into the run that has a database. The forced failure itself is
 * tests/the-bell-write-rolls-back-db.test.js, which needs MySQL and skips without it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const ROUTES = fs.readFileSync(path.join(ROOT, 'backend', 'routes', 'messages.api.routes.js'), 'utf8');
const RUNNER = fs.readFileSync(path.join(ROOT, 'tests', 'run-api-if-databases.js'), 'utf8');

function bodyOf(name) {
  const at = ROUTES.indexOf('function ' + name + '(');
  assert.ok(at > -1, name + ' is still in the messages route');
  let depth = 0;
  const open = ROUTES.indexOf('{', at);
  for (let i = open; i < ROUTES.length; i += 1) {
    if (ROUTES[i] === '{') depth += 1;
    else if (ROUTES[i] === '}') {
      depth -= 1;
      if (depth === 0) return ROUTES.slice(at, i + 1);
    }
  }
  throw new Error(name + ' has no closing brace');
}

test('a message and its bells are written in one transaction', () => {
  const body = bodyOf('appendToThread');
  assert.match(body, /return transaction\(async \(conn\) => \{/, 'the message write opens a transaction');
  assert.match(body, /await notifyThreadRecipients\(conn, threadId/, 'the bells ride that connection');
});

test('the bell insert uses the transaction connection, never the pool', () => {
  const body = bodyOf('notifyThreadRecipients');
  assert.match(body, /conn\.execute\(\s*'INSERT INTO notifications/, 'the insert is on conn');
  assert.equal(/\bquery(All)?\(/.test(body), false, 'nothing in the bell path reaches the pool');
});

test('the forced-failure spec exists and the database run carries it', () => {
  const spec = path.join(ROOT, 'tests', 'the-bell-write-rolls-back-db.test.js');
  assert.ok(fs.existsSync(spec), 'the spec that forces the failure is a file in tests/');
  assert.match(RUNNER, /the-bell-write-rolls-back-db\.test\.js/, 'and the run with a database picks it up');
});
