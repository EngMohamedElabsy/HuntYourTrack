'use strict';
/**
 * What a refused sign-in says.
 *
 *   node --test tests/signin-refusal.test.js
 *
 * Two refusals answer the same way on purpose, because a different answer would say which addresses
 * are registered: an address with no account, and a password that does not match. The exception is a
 * database with no accounts in it at all, which refuses every address and every password, and is
 * exactly the state a fresh checkout reaches when the migration runs and the seed does not.
 *
 * Pure: no database, no server. The route calls the same function these tests call.
 */
const test = require('node:test');
const assert = require('node:assert');

const { refusalFor, NO_ACCOUNTS_MESSAGE } = require('../backend/lib/signin-refusal');

test('an empty database says so, and names the command, for any address', () => {
  const refusal = refusalFor({ reason: 'no-account', email: 'student@huntyourtrack.local', anyAccount: false });
  assert.equal(refusal.code, 'AUTH_NO_ACCOUNTS');
  assert.equal(refusal.message, NO_ACCOUNTS_MESSAGE);
  assert.match(refusal.message, /npm run seed/);
  assert.match(refusal.message, /no accounts in it yet/);
  assert.match(refusal.message, /including the demo ones/, 'a person typing the demo password is told it is not their fault');
  assert.match(refusal.log.join('\n'), /no accounts at all/);
  assert.match(refusal.log.join('\n'), /create them: npm run seed/);
});

test('an address with no account, in a database that has others, stays generic', () => {
  const refusal = refusalFor({ reason: 'no-account', email: 'nobody@example.com', anyAccount: true });
  assert.equal(refusal.code, 'AUTH_BAD_CREDENTIALS');
  assert.equal(refusal.message, 'Invalid email or password.');
  assert.doesNotMatch(refusal.message, /no accounts/);
  assert.match(refusal.log.join('\n'), /no account with the address nobody@example\.com/);
});

test('a wrong password stays generic in the answer and is named in the log', () => {
  const refusal = refusalFor({ reason: 'wrong-password', email: 'student@huntyourtrack.local' });
  assert.equal(refusal.code, 'AUTH_BAD_CREDENTIALS');
  assert.equal(refusal.message, 'Invalid email or password.');
  assert.match(refusal.log.join('\n'), /wrong password for student@huntyourtrack\.local/);
});

test('the two generic refusals are indistinguishable from the answer', () => {
  const noAccount = refusalFor({ reason: 'no-account', email: 'a@b.c', anyAccount: true });
  const wrongPassword = refusalFor({ reason: 'wrong-password', email: 'a@b.c' });
  assert.equal(noAccount.code, wrongPassword.code);
  assert.equal(noAccount.message, wrongPassword.message);
});

test('the empty-database answer does not repeat the address back', () => {
  const refusal = refusalFor({ reason: 'no-account', email: 'someone@example.com', anyAccount: false });
  assert.doesNotMatch(refusal.message, /someone@example\.com/, 'the answer is about the database, not the address');
  assert.match(refusal.log.join('\n'), /someone@example\.com/, 'the log may name it; the browser may not');
});
