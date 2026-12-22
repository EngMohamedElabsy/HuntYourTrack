'use strict';
/**
 * Which of the documented demo seats a database holds, and what each surface says about it.
 *
 *   node --test tests/account-seats.test.js
 *
 * Three states, three answers, and the second one is the quiet fault this exists for: a database
 * that was seeded without SEED_DEMO_ADMIN holds accounts and none of the five seats the docs name,
 * so `student@huntyourtrack.local` with the documented password answers "Invalid email or password"
 * - the sentence a typo gets, for a password that is right.
 *
 * Nothing here needs a database: the queries take the MySQL helpers as an argument.
 */
const test = require('node:test');
const assert = require('node:assert');

const {
  SEAT_EMAILS,
  splitSeats,
  seatsNotice,
  startupLine,
} = require('../backend/lib/account-seats');
const { NO_ACCOUNTS_MESSAGE } = require('../backend/lib/signin-refusal');
const { DEMO_ACCOUNTS } = require('../backend/seed/demo-accounts');

test('the seats are the five the seed creates, and the list has one owner', () => {
  assert.deepStrictEqual(SEAT_EMAILS, DEMO_ACCOUNTS.map((account) => account.email.toLowerCase()));
  assert.strictEqual(SEAT_EMAILS.length, 5);
  assert.ok(SEAT_EMAILS.includes('student@huntyourtrack.local'));
  assert.ok(SEAT_EMAILS.includes('youssef.kamal@example.com'));
});

test('a database holding every seat has nothing missing and nothing to say', () => {
  const { held, missing } = splitSeats(SEAT_EMAILS);
  assert.deepStrictEqual(held, SEAT_EMAILS);
  assert.deepStrictEqual(missing, []);
  assert.strictEqual(seatsNotice({ total: 5, missing }), null);
  assert.strictEqual(startupLine({ total: 5, missing }), null);
});

test('the addresses are compared without their case or padding', () => {
  const { missing } = splitSeats([' Student@HuntYourTrack.local ', 'YOUSSEF.KAMAL@EXAMPLE.COM']);
  assert.strictEqual(missing.length, 3);
  assert.ok(!missing.includes('student@huntyourtrack.local'));
});

test('an empty table is the whole-database sentence, and it is the one the 401 prints', () => {
  const notice = seatsNotice({ total: 0, missing: SEAT_EMAILS });
  assert.strictEqual(notice.code, 'AUTH_NO_ACCOUNTS');
  assert.strictEqual(notice.message, NO_ACCOUNTS_MESSAGE);
});

test('accounts but no demo seats names every missing seat and the command that creates them', () => {
  const notice = seatsNotice({ total: 1, missing: SEAT_EMAILS });
  assert.strictEqual(notice.code, 'AUTH_DEMO_SEATS_MISSING');
  for (const email of SEAT_EMAILS) assert.ok(notice.message.includes(email), email);
  assert.match(notice.message, /npm run seed/);
  assert.match(notice.message, /SEED_DEMO_ADMIN=true/);
  assert.match(notice.message, /whatever the password/);
});

test('the notice names what is absent and what is there, without mixing the two', () => {
  const missing = ['provider@huntyourtrack.local', 'youssef.kamal@example.com'];
  const notice = seatsNotice({ total: 3, missing });
  const [absentPart, rest] = notice.message.split('It does hold these demo seats: ');
  assert.ok(absentPart.includes('provider@huntyourtrack.local'));
  assert.ok(absentPart.includes('youssef.kamal@example.com'));
  assert.ok(!absentPart.includes('student@huntyourtrack.local'), 'a seat that is there is not listed as missing');
  assert.ok(rest.includes('student@huntyourtrack.local'), 'the seats that are there are named too');
  assert.ok(rest.includes('employer@huntyourtrack.local'));
});

test('a missing administrator gets create-admin, not a re-seed, and the line names the seats that are there', () => {
  const missing = ['youssef.kamal@example.com'];
  const notice = seatsNotice({ total: 4, missing });
  assert.strictEqual(notice.code, 'AUTH_DEMO_SEATS_MISSING');
  assert.match(notice.message, /node backend\/seed\/create-admin\.js --email youssef\.kamal@example\.com/);
  assert.match(notice.message, /creates the administrator only|Create the administrator only/);
  assert.match(notice.message, /promotes it to administrator and resets its password/);
  assert.strictEqual(notice.message.includes('npm run seed'), false, 'a full re-seed is not the fix for one missing admin');
  assert.ok(notice.message.includes('student@huntyourtrack.local'));

  const line = startupLine({ total: 4, missing });
  assert.match(line, /^\[startup\] /);
  assert.strictEqual(line.includes('\n'), false);
  assert.match(line, /create-admin/);
  assert.strictEqual(line.includes('npm run seed'), false);
  assert.match(line, /student@huntyourtrack\.local/, 'the line says which seats the database does hold');
});

test('a missing student or employer seat still points at the seed, and says it re-writes the catalogue', () => {
  const notice = seatsNotice({ total: 4, missing: ['student@huntyourtrack.local', 'youssef.kamal@example.com'] });
  assert.match(notice.message, /create-admin/);
  assert.match(notice.message, /npm run seed/);
  assert.match(notice.message, /re-writes the catalogue/);
});

test('the startup line is one line, and silent when there is nothing wrong', () => {
  const line = startupLine({ total: 4, missing: ['student@huntyourtrack.local'] });
  assert.match(line, /^\[startup\] /);
  assert.strictEqual(line.includes('\n'), false);
  assert.match(line, /student@huntyourtrack.local/);
  assert.strictEqual(startupLine({ total: 0, missing: SEAT_EMAILS }), null, 'the empty table has its own two lines');
});

test('a notice never mentions an address that is not one of the documented seats', () => {
  const notice = seatsNotice({ total: 2, missing: SEAT_EMAILS });
  const sentence = notice.message;
  for (const email of ['someone@example.com', 'ops@corp.example']) {
    assert.strictEqual(sentence.includes(email), false, email);
  }
});
