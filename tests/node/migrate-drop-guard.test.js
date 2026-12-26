'use strict';
/*
 * `--drop` empties a database, and `npm run reset` is that command plus the seed.
 *
 * The name of the database lives in .env, where the person typing the command cannot see it, and
 * the loss that prompted this file was a reset run from a checkout whose .env named a database
 * holding the only copy of the accounts. So the drop now says what it is about to destroy and
 * asks for that name back - typed at a terminal, or passed by a caller that already named it.
 *
 * Nothing here needs a database: every case below is a refusal, and a refusal happens before the
 * migrator connects to anything. The one case that would drop data is proved by the reset test
 * next door, which passes the probe database name on purpose.
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { dropTarget, dropConfirmation } = require('../../backend/db/migrate');

const ROOT = require('../paths').ROOT;
const MIGRATE = path.join(ROOT, 'backend', 'db', 'migrate.js');

/** run the migrator the way a script without a terminal would: piped stdio, no confirmation */
function runDrop(argv, environment = {}) {
  return spawnSync(process.execPath, [MIGRATE, '--drop', ...argv], {
    cwd: ROOT,
    encoding: 'utf-8',
    timeout: 60000,
    env: { ...process.env, CONFIRM_DROP_DATABASE: '', ...environment },
  });
}

test('the target is the database the connection will use, defaulted the same way', () => {
  assert.deepEqual(dropTarget({ MYSQL_DB: 'a', MYSQL_HOST: 'h', MYSQL_PORT: '3307' }), { database: 'a', host: 'h', port: '3307' });
  assert.deepEqual(dropTarget({}), { database: 'huntyourtrack', host: '127.0.0.1', port: '3306' });
  assert.equal(dropTarget({ MYSQL_DB: '  spaced  ' }).database, 'spaced');
});

test('the confirmation is read from the flag, the flag with an equals sign, or the environment', () => {
  assert.equal(dropConfirmation([], {}), '', 'no confirmation offered');
  assert.equal(dropConfirmation(['--confirm-drop', 'db1'], {}), 'db1');
  assert.equal(dropConfirmation(['--confirm-drop=db2'], {}), 'db2');
  assert.equal(dropConfirmation(['--other'], { CONFIRM_DROP_DATABASE: 'db3' }), 'db3');
  assert.equal(dropConfirmation(['--confirm-drop'], {}), '', 'a flag with no value confirms nothing');
  assert.equal(dropConfirmation(['--confirm-drop', 'db'], { CONFIRM_DROP_DATABASE: 'other' }), 'db', 'the flag wins');
});

test('without a terminal and without a name it refuses, and names the database it did not drop', () => {
  const run = runDrop([], { MYSQL_DB: 'guard_probe_never_touched' });
  assert.equal(run.status, 1, `it should refuse: ${run.stdout}${run.stderr}`);
  assert.match(run.stderr, /Refused: nothing was dropped/, 'the refusal says nothing was dropped');
  assert.match(run.stderr, /guard_probe_never_touched/, 'the refusal names the database it would have dropped');
  assert.match(run.stderr, /--confirm-drop guard_probe_never_touched/, 'the refusal says how to confirm it');
  assert.doesNotMatch(run.stdout + run.stderr, /dropped \d+ table/, 'nothing was dropped');
  assert.doesNotMatch(run.stdout + run.stderr, /\[migrate\] plan:/, 'the migrations did not run');
});

test('a name that is not the database it would drop is refused, and both names are printed', () => {
  const run = runDrop(['--confirm-drop', 'some_other_database'], { MYSQL_DB: 'guard_probe_never_touched' });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /some_other_database/, 'the name it was given');
  assert.match(run.stderr, /guard_probe_never_touched/, 'the name it would have dropped');
  assert.match(run.stderr, /Nothing was dropped/);
});

test('a confirmation in the environment is not a confirmation typed by a person', () => {
  // the value has to be the database name either way; an empty variable is not a pass
  const run = runDrop([], { MYSQL_DB: 'guard_probe_never_touched', CONFIRM_DROP_DATABASE: ' ' });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /Refused/);
});
