'use strict';
/**
 * The account that owns a company holds a seat on it, from the moment the account exists.
 *
 * THE DEFECT THIS HOLDS, measured on a fresh database before the fix: the seeded employer and every
 * employer that registered after 056_employer_memberships.sql ran had no row in employer_members.
 * Nothing refused them - backend/lib/employer-membership.js falls back to "its own company, owner"
 * for an employer with no row - but the team screen builds its list from that table, so the person
 * who owned the account opened Team and read an empty list, with counts.members at 0. The page was
 * telling the truth about the table and a lie about the account.
 *
 * WHAT IS ASSERTED, AND WHERE. Every assertion here reads employer_members, not the API's answer:
 * a route that answered 200 while writing nothing is exactly the shape of the bug. The API is
 * cross-checked once (counts.members and isYou on GET /employers/team), because a row nobody can
 * see is not the fix either.
 *
 * The three paths that write the row are covered separately, because they are separate code:
 *   1. registration (POST /auth/register with role employer -> ensureOwnerSeat in the route)
 *   2. the seed (insert the account, then the same ensureOwnerSeat call the seed makes)
 *   3. the migration, for accounts that already existed (071's INSERT, run from the file itself so
 *      the test cannot drift from what a database actually executes)
 *
 * Needs MySQL; tests/run-api-if-databases.js runs it when a database answers.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');

const { uniqueUsername } = require('../../backend/lib/accounts');
const { createApp } = require('../../backend/app');
const mongo = require('../../backend/db/mongo');
const { pool, queryAll } = require('../../backend/db/mysql');
const membership = require('../../backend/lib/employer-membership');

let server;
let base;
const created = [];

async function api(pathname, options = {}) {
  const response = await fetch(base + pathname, options);
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: response.status, body };
}

async function seatsOf(accountId) {
  return queryAll(
    'SELECT * FROM employer_members WHERE member_user_id = ? ORDER BY id',
    [accountId]
  );
}

/* An employer account the way 056-era data looks: the row exists, the seat does not. Used for the
   two paths that are not registration. */
async function makeEmployerWithoutSeat() {
  const email = `seat-${crypto.randomBytes(5).toString('hex')}@huntyourtrack.test`;
  const hash = await bcrypt.hash('TestPass123!', 4);
  const result = await queryAll(
    'INSERT INTO accounts (uuid, username, email, password_hash, full_name, role) VALUES (?, ?, ?, ?, ?, ?)',
    [crypto.randomUUID(), await uniqueUsername(email), email, hash, 'Seat Test Employer', 'employer']
  );
  created.push(result.insertId);
  return { id: result.insertId, email };
}

/** The backfill statement, read from the migration a database actually runs. */
function backfillStatement() {
  const file = path.join(__dirname, '..', '..', 'database', 'sql', 'employer', '071_employer_owner_seat.sql');
  const sql = fs.readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');
  const statement = sql.split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .find((part) => /^INSERT INTO employer_members/i.test(part));
  assert.ok(statement, '071 must still hold the INSERT that backfills the owner seat');
  return statement;
}

test.before(async () => {
  await mongo.connect();
  const app = createApp();
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

test.after(async () => {
  for (const id of created) {
    await queryAll('DELETE FROM employer_members WHERE member_user_id = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM app_sessions WHERE user_id = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM app_users WHERE id = ?', [id]).catch(() => {});
  }
  if (server.closeAllConnections) server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await mongo.close();
  await pool.end();
});

test('an employer that registers holds its owner seat in the database', async () => {
  const email = `reg-${crypto.randomBytes(5).toString('hex')}@huntyourtrack.test`;
  const registered = await api('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'TestPass123!', name: 'Registered Employer', role: 'employer' }),
  });
  assert.equal(registered.status, 201, JSON.stringify(registered.body));
  const id = registered.body.user.numericId;
  created.push(id);

  const seats = await seatsOf(id);
  assert.equal(seats.length, 1, `registration must leave exactly one seat, found ${seats.length}`);
  assert.equal(Number(seats[0].employer_user_id), Number(id), 'the seat is on the account itself');
  assert.equal(seats[0].role, 'owner');
  assert.equal(seats[0].status, 'active');

  /* And the row is the one the team screen reads: a seat nobody can see would not be the fix. */
  const team = await api('/employers/team', { headers: { Authorization: `Bearer ${registered.body.token}` } });
  assert.equal(team.status, 200, JSON.stringify(team.body));
  assert.equal(team.body.counts.members, 1);
  assert.deepEqual(team.body.members.map((m) => [m.role, m.isYou]), [['owner', true]]);
});

test('the seed path writes the same row, and writing it twice leaves one', async () => {
  const employer = await makeEmployerWithoutSeat();
  assert.equal((await seatsOf(employer.id)).length, 0, 'the fixture starts with no seat');

  /* Exactly what backend/seed/seed.js does for an employer account, on the line after the insert. */
  await membership.ensureOwnerSeat(employer.id);
  const seats = await seatsOf(employer.id);
  assert.equal(seats.length, 1);
  assert.equal(seats[0].role, 'owner');
  assert.equal(seats[0].status, 'active');
  assert.equal(Number(seats[0].employer_user_id), Number(employer.id));

  /* A second seed run must not add a second seat. */
  await membership.ensureOwnerSeat(employer.id);
  assert.equal((await seatsOf(employer.id)).length, 1);
});

test('the migration backfills an employer that already existed, once', async () => {
  const employer = await makeEmployerWithoutSeat();
  assert.equal((await seatsOf(employer.id)).length, 0);

  await queryAll(backfillStatement());
  const seats = await seatsOf(employer.id);
  assert.equal(seats.length, 1, 'the backfill must seat an employer that had no row');
  assert.equal(seats[0].role, 'owner');
  assert.equal(seats[0].status, 'active');

  /* Idempotent: the migration is run again on every database that records it once. */
  await queryAll(backfillStatement());
  assert.equal((await seatsOf(employer.id)).length, 1);
});

test('the backfill does not resurrect a seat somebody removed', async () => {
  const employer = await makeEmployerWithoutSeat();
  await membership.ensureOwnerSeat(employer.id);
  await queryAll("UPDATE employer_members SET status = 'removed', removed_at = NOW() WHERE member_user_id = ?", [employer.id]);

  await queryAll(backfillStatement());
  const seats = await seatsOf(employer.id);
  assert.equal(seats.length, 1, 'a removed seat is a row, and the backfill must leave it alone');
  assert.equal(seats[0].status, 'removed');
});
