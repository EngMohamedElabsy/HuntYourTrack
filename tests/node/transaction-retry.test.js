'use strict';
/*
 * A deadlock is the database telling the client to try again.
 *
 * Measured on MySQL before this: eight simultaneous messages produced five HTTP 500s, each one
 * "Deadlock found when trying to get lock; try restarting transaction" (errno 1213), because
 * transaction() rolled back and re-threw and nothing retried. Two people replying at the same
 * moment is the exact case the message threads exist for, so a 500 there is the product failing at
 * its own demo.
 *
 * There is no MySQL in this test, so the connection is a fake: it fails the first attempts with a
 * deadlock and then succeeds. What is asserted is the contract the caller depends on - the retry
 * happens, the rollback happens before the retry, a non-transient error is thrown at once, and the
 * attempts are bounded - not that MySQL behaves, which only the database lane can show.
 *
 *   node --test tests/transaction-retry.test.js
 */
const test = require('node:test');
const assert = require('node:assert');

const { transaction, isRetryableDbError } = require('../../backend/db/mysql');

function fakeConnection(log) {
  return {
    beginTransaction: async () => { log.push('begin'); },
    commit: async () => { log.push('commit'); },
    rollback: async () => { log.push('rollback'); },
    release: () => { log.push('release'); },
  };
}

const deadlock = () => Object.assign(new Error('Deadlock found when trying to get lock; try restarting transaction'), { errno: 1213, code: 'ER_LOCK_DEADLOCK' });
const lockWait = () => Object.assign(new Error('Lock wait timeout exceeded; try restarting transaction'), { errno: 1205, code: 'ER_LOCK_WAIT_TIMEOUT' });
const syntax = () => Object.assign(new Error('You have an error in your SQL syntax'), { errno: 1064, code: 'ER_PARSE_ERROR' });

test('a deadlocked transaction is retried and its result returned', async () => {
  const log = [];
  let attempts = 0;
  const result = await transaction(async () => {
    attempts += 1;
    log.push('body' + attempts);
    if (attempts < 3) throw deadlock();
    return 'committed';
  }, { getConnection: async () => fakeConnection(log) });

  assert.strictEqual(result, 'committed', 'the third attempt commits and its value comes back');
  assert.strictEqual(attempts, 3, 'the body ran three times');
  /* every failed attempt is rolled back before the next one starts, which is what makes the retry a
     clean re-attempt rather than a second write on top of a half-finished first */
  assert.deepStrictEqual(log, ['begin', 'body1', 'rollback', 'release', 'begin', 'body2', 'rollback', 'release', 'begin', 'body3', 'commit', 'release'],
    'rollback and release happen before each retry: ' + JSON.stringify(log));
});

test('a lock wait timeout is retried too', async () => {
  let attempts = 0;
  const out = await transaction(async () => { attempts += 1; if (attempts === 1) throw lockWait(); return attempts; }, { getConnection: async () => fakeConnection([]) });
  assert.strictEqual(out, 2, 'the second attempt succeeded');
});

test('any other error is thrown at once, without a second attempt', async () => {
  let attempts = 0;
  await assert.rejects(
    () => transaction(async () => { attempts += 1; throw syntax(); }, { getConnection: async () => fakeConnection([]) }),
    (err) => err.errno === 1064
  );
  assert.strictEqual(attempts, 1, 'a syntax error is not transient and must not be retried');
});

test('retries are bounded, and the last error is the one the caller sees', async () => {
  let attempts = 0;
  await assert.rejects(
    () => transaction(async () => { attempts += 1; throw deadlock(); }, { getConnection: async () => fakeConnection([]) }),
    (err) => err.errno === 1213
  );
  assert.strictEqual(attempts, 3, 'three attempts by default, then it gives up rather than spinning');
});

test('the retryable set is exactly the two transient lock errors', () => {
  assert.strictEqual(isRetryableDbError(deadlock()), true);
  assert.strictEqual(isRetryableDbError(lockWait()), true);
  assert.strictEqual(isRetryableDbError(syntax()), false);
  assert.strictEqual(isRetryableDbError(new Error('no errno at all')), false);
  assert.strictEqual(isRetryableDbError(null), false);
});
