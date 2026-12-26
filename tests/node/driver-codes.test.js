'use strict';
/**
 * One answer for "a database did not answer", whichever driver said so.
 *
 *   node --test tests/driver-codes.test.js
 *
 * The fault this holds: with MySQL stopped, /api/v1/courses answered 503 with code DB_UNREACHABLE and
 * a sentence; with MongoDB stopped, /api/v1/opportunities answered a bare 500 "Failed to fetch
 * opportunities". The controller caught the driver error first, and the list of codes that mean
 * "unreachable" lived in the server's error handler only, so the controller could not recognise it.
 *
 * The two drivers spell it differently: MySQL raises a system code (ECONNREFUSED) on the error,
 * MongoDB raises a class (MongoServerSelectionError) whose code is a name and which sometimes carries
 * the real reason on its cause. Both spellings are in the list, and the walk follows the cause chain.
 */
const test = require('node:test');
const assert = require('node:assert');

const { isUnreachable, UNREACHABLE_CODES } = require('../../backend/lib/driver-codes');

test('a refused MySQL connection is unreachable', () => {
  assert.strictEqual(isUnreachable(Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' })), true);
});

test('a MongoDB selection failure is unreachable, by class name', () => {
  const err = new Error('connect ECONNREFUSED 127.0.0.1:27017');
  err.name = 'MongoServerSelectionError';
  assert.strictEqual(isUnreachable(err), true);
});

test('a driver that hides the reason on its cause is still unreachable', () => {
  const inner = Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
  const outer = Object.assign(new Error('operation failed'), { name: 'MongoServerSelectionError', cause: inner });
  assert.strictEqual(isUnreachable(outer), true);
});

test('a closed pool is unreachable', () => {
  assert.strictEqual(isUnreachable(Object.assign(new Error('pool'), { code: 'POOL_CLOSED' })), true);
});

test('an ordinary error is not', () => {
  assert.strictEqual(isUnreachable(new Error('something else')), false);
  assert.strictEqual(isUnreachable(Object.assign(new Error('bad field'), { code: 'ER_BAD_FIELD_ERROR' })), false);
  assert.strictEqual(isUnreachable(Object.assign(new Error('nope'), { code: 'NO_ROUTE' })), false);
  assert.strictEqual(isUnreachable(null), false);
  assert.strictEqual(isUnreachable(undefined), false);
  assert.strictEqual(isUnreachable('ECONNREFUSED'), false, 'a bare string is not an error');
});

test('a cause loop does not hang the walk', () => {
  const a = new Error('a');
  const b = new Error('b');
  a.cause = b;
  b.cause = a;
  assert.strictEqual(isUnreachable(a), false);
});

test('the list carries both drivers, which is the point of one list', () => {
  assert.ok(UNREACHABLE_CODES.has('ECONNREFUSED'));
  assert.ok(UNREACHABLE_CODES.has('MongoServerSelectionError'));
});
