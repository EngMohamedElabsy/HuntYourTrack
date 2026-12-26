'use strict';
/**
 * Which of the documented demo seats a database holds, and the one line a start prints about them.
 *
 *   node --test tests/account-seats.test.js
 *
 * The start prints the real number of accounts and the seats that are there, and nothing else: not
 * the seats that are missing, and no command to run. That is the correction of 22 December - the
 * line used to be a paragraph naming the missing seats and the script that creates them, and the
 * sign-in card printed the same paragraph in red before anybody had typed.
 *
 * Nothing here needs a database: the queries take the MySQL helpers as an argument.
 */
const test = require('node:test');
const assert = require('node:assert');

const {
  SEAT_EMAILS,
  splitSeats,
  startupLine,
} = require('../../backend/lib/account-seats');
const { DEMO_ACCOUNTS } = require('../../backend/seed/demo-accounts');

test('the seats are the five the seed creates, and the list has one owner', () => {
  assert.deepStrictEqual(SEAT_EMAILS, DEMO_ACCOUNTS.map((account) => account.email.toLowerCase()));
  assert.strictEqual(SEAT_EMAILS.length, 5);
  assert.ok(SEAT_EMAILS.includes('student@huntyourtrack.local'));
  assert.ok(SEAT_EMAILS.includes('youssef.kamal@example.com'));
});

test('the line names the real total and the seats that are there, and nothing else', () => {
  const line = startupLine({ total: 4, missing: ['youssef.kamal@example.com'] });
  assert.match(line, /^\[startup\] /);
  assert.strictEqual(line.includes('\n'), false, 'one line');
  assert.match(line, /4 account\(s\)/);
  assert.match(line, /student@huntyourtrack\.local/);
  assert.match(line, /admin@huntyourtrack\.local/);
  assert.strictEqual(line.includes('youssef.kamal@example.com'), false, 'a missing seat is not named');
  assert.doesNotMatch(line, /npm run seed/);
  assert.doesNotMatch(line, /create-admin/);
  assert.doesNotMatch(line, /Not the demo seats/);
});

test('a database holding every seat still gets the line, because the total is the fact', () => {
  const line = startupLine({ total: 5, missing: [] });
  assert.match(line, /5 account\(s\)/);
  for (const email of SEAT_EMAILS) assert.ok(line.includes(email), email);
});

test('no seat present is said once, without a command', () => {
  const line = startupLine({ total: 7, missing: SEAT_EMAILS });
  assert.match(line, /7 account\(s\)/);
  assert.match(line, /no demo seat present/);
  assert.doesNotMatch(line, /npm run seed/);
});

test('an empty table says nothing at all here: the start has its own two lines for that', () => {
  assert.strictEqual(startupLine({ total: 0, missing: SEAT_EMAILS }), null);
});

test('the addresses are compared without their case or padding', () => {
  const { missing } = splitSeats([' Student@HuntYourTrack.local ', 'YOUSSEF.KAMAL@EXAMPLE.COM']);
  assert.strictEqual(missing.length, 3);
  assert.ok(!missing.includes('student@huntyourtrack.local'));
});

test('a line never mentions an address that is not one of the documented seats', () => {
  const line = startupLine({ total: 2, missing: SEAT_EMAILS });
  for (const email of ['someone@example.com', 'ops@corp.example']) {
    assert.strictEqual(line.includes(email), false, email);
  }
});

test('the demo console seat is an administrator with the demo password, and the head seat is not', () => {
  const demoAdmin = DEMO_ACCOUNTS.find((account) => account.email === 'admin@huntyourtrack.local');
  assert.strictEqual(demoAdmin.role, 'admin', 'an address that says admin must land on the console');
  assert.strictEqual(demoAdmin.demo_password, true);
  const head = DEMO_ACCOUNTS.find((account) => account.email === 'youssef.kamal@example.com');
  assert.strictEqual(head.role, 'admin');
  assert.ok(!head.demo_password, 'the head seat takes ADMIN_PASSWORD, never the published demo one');
});
