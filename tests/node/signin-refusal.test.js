'use strict';
/**
 * What a refused sign-in says.
 *
 *   node --test tests/signin-refusal.test.js
 *
 * The answer stays generic, because a different one would say which addresses are registered. Two
 * things changed on 22 December, both because the sign-in card is the front door of a demo:
 *
 *   the empty-database sentence is one short line and carries no command - the console has the
 *   advice, the card does not;
 *   the refusal says which of the two it was on `detail`, which the route hands to the browser
 *   outside production only, so the card can print "No account with that email address." on a
 *   laptop without a public page ever saying which addresses exist.
 *
 * Pure: no database, no server. The route calls the same function these tests call.
 */
const test = require('node:test');
const assert = require('node:assert');

const { refusalFor, NO_ACCOUNTS_MESSAGE } = require('../../backend/lib/signin-refusal');

test('an empty database says so in one short line, with no command on the screen', () => {
  const refusal = refusalFor({ reason: 'no-account', email: 'student@huntyourtrack.local', anyAccount: false });
  assert.equal(refusal.code, 'AUTH_NO_ACCOUNTS');
  assert.equal(refusal.message, NO_ACCOUNTS_MESSAGE);
  assert.equal(NO_ACCOUNTS_MESSAGE, 'This database has no accounts in it yet.');
  assert.doesNotMatch(refusal.message, /npm run seed/);
  assert.doesNotMatch(refusal.message, /SEED_DEMO_ADMIN/);
  assert.match(refusal.log.join('\n'), /no accounts at all/);
  assert.match(refusal.log.join('\n'), /create them: npm run seed/, 'the terminal keeps the advice');
});

test('an address with no account, in a database that has others, stays generic and says which it was', () => {
  const refusal = refusalFor({ reason: 'no-account', email: 'nobody@example.com', anyAccount: true });
  assert.equal(refusal.code, 'AUTH_BAD_CREDENTIALS');
  assert.equal(refusal.message, 'Invalid email or password.');
  assert.equal(refusal.detail, 'no-account');
  assert.match(refusal.log.join('\n'), /no account with the address nobody@example\.com/);
});

test('a wrong password stays generic in the answer, names it on detail, and is named in the log', () => {
  const refusal = refusalFor({ reason: 'wrong-password', email: 'student@huntyourtrack.local' });
  assert.equal(refusal.code, 'AUTH_BAD_CREDENTIALS');
  assert.equal(refusal.message, 'Invalid email or password.');
  assert.equal(refusal.detail, 'wrong-password');
  assert.match(refusal.log.join('\n'), /wrong password for student@huntyourtrack\.local/);
});

test('the two refusals are indistinguishable from the answer itself', () => {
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
