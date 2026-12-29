'use strict';
/**
 * The legacy create path, against real MySQL.
 *
 * `dbCreateUser` wrote into `users` for months, and since 016_accounts.sql `users` is a read view
 * over `accounts`: the statement named a column the view does not have and targeted something that
 * is not a table. Nothing caught it because both of its HTTP callers sit behind routes the newer
 * API answers first, so no request ever reached it - `POST /api/v1/auth/register` is answered by
 * the API router, and this controller is only still reachable through the legacy bridge's
 * `PATCH /api/v1/auth/profile`.
 *
 * `tests/no-insert-into-users-view.test.js` holds the shape of the statement. This file holds its
 * effect: it calls the handler the way the legacy route would and then reads the database back.
 * It cannot live in `npm test`, which has to stay green with no database running, so it lives
 * behind tests/run-api-if-databases.js and is skipped wherever MySQL is not reachable.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const { handleRegister } = require('../../backend/controllers/auth.controller');
const { queryAll, one } = require('../../backend/db/mysql');

const created = [];

/* The legacy handlers read the body as the raw string the bridge kept for them, so that is what
   this passes: the same shape the route would hand over. The controller answers through
   sendJSON, which is writeHead + end, so the stand-in captures those two rather than a framework's
   status/json pair. */
function fakeResponse() {
  return {
    statusCode: 0,
    headers: null,
    body: '',
    writeHead(code, headers) { this.statusCode = code; this.headers = headers || null; return this; },
    end(chunk) { if (chunk !== undefined) this.body += String(chunk); return this; },
    setHeader() {},
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = JSON.stringify(payload); return this; },
    get payload() {
      try { return this.body ? JSON.parse(this.body) : null; } catch (err) { return this.body; }
    },
  };
}

async function register({ name, email, password }) {
  const res = fakeResponse();
  await handleRegister({ rawBody: JSON.stringify({ name, email, password }) }, res, JSON.stringify({ name, email, password }));
  return res;
}

const emailFor = () => `legacy-create-${crypto.randomUUID().slice(0, 8)}@example.invalid`;

test.after(async () => {
  for (const email of created) {
    // the rows this file made, and nothing else: the username is unique per row, so the email is
    // the safe key
    // eslint-disable-next-line no-await-in-loop
    await queryAll('DELETE FROM accounts WHERE email = ?', [email]);
  }
});

test('the legacy create path writes an account the users view can still read', async () => {
  const email = emailFor();
  created.push(email);
  const res = await register({ name: 'Legacy Create Test', email, password: 'LegacyLocal2026!' });

  assert.equal(res.statusCode, 201, 'the handler answered 201 rather than an error: ' + JSON.stringify(res.payload).slice(0, 300));
  assert.equal(res.payload && res.payload.success, true, 'and said it succeeded: ' + JSON.stringify(res.payload).slice(0, 300));

  const account = await one(
    'SELECT id, uuid, username, email, full_name, role, email_verified, legacy_id, origin FROM accounts WHERE email = ? LIMIT 1',
    [email]
  );
  assert.ok(account, 'the row is in the accounts table, which is the point of the fix');
  assert.ok(account.username, 'the account carries the handle the column requires');
  assert.equal(account.origin, 'legacy', 'the row says which stack created it');
  assert.ok(account.legacy_id, 'the row keeps the id this controller hands back');

  /* The controller reads the account back through the users view, so the row has to be visible
     there. A row with no legacy_id is invisible to that view and the handler would lose it. */
  const throughView = await one('SELECT id, email, full_name FROM users WHERE email = ? LIMIT 1', [email]);
  assert.ok(throughView, 'the users view resolves the account it just created');
  assert.equal(throughView.id, account.legacy_id, 'the view hands back the legacy id, not the accounts id');
});

test('two accounts with the same local part get different usernames', async () => {
  const local = 'legacy-dupe-' + crypto.randomUUID().slice(0, 6);
  const first = `${local}@example.invalid`;
  const second = `${local}@example.org`;
  created.push(first, second);

  await register({ name: 'Legacy Dupe One', email: first, password: 'LegacyLocal2026!' });
  await register({ name: 'Legacy Dupe Two', email: second, password: 'LegacyLocal2026!' });

  const rows = await queryAll('SELECT email, username FROM accounts WHERE email IN (?, ?) ORDER BY email', [first, second]);
  assert.equal(rows.length, 2, 'both accounts were created: ' + JSON.stringify(rows));
  assert.notEqual(rows[0].username, rows[1].username, 'the uniqueness rule gave the second row its own handle');
  for (const row of rows) assert.match(row.username, new RegExp('^' + local), 'both usernames start from the local part: ' + row.username);
});
