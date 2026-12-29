'use strict';
/**
 * A company invitation that is not open says so, in its own code and with its own instruction.
 *
 * THE DEFECT THIS HOLDS, measured on the seeded stack: an invitation link that the company had
 * cancelled answered 410 with `code: "QUIZ_EXPIRED"` and the fix line "Ask for a new quiz (GET
 * /api/v1/courses/:id/quiz)". The sentence above it was right - "The company cancelled this
 * invitation" - and the two lines under it were about a different surface, because the three 410s in
 * backend/routes/employers.api.routes.js named no code and backend/lib/failures.js answered every
 * bare 410 with the quiz entry.
 *
 * WHAT IS ASSERTED. The three states a link can be in that are not "open" - revoked, already used,
 * and unknown - each answer with a code of their own and a fix that names the company, and none of
 * them mentions a quiz. The retired endpoint that also answers 410 keeps a 410 and gets the neutral
 * code, so the status and the sentence a caller already branches on do not move.
 *
 * Needs MySQL; tests/run-api-if-databases.js runs it when a database answers.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');

const { uniqueUsername } = require('../../backend/lib/accounts');
const { createApp } = require('../../backend/app');
const mongo = require('../../backend/db/mongo');
const { pool, queryAll } = require('../../backend/db/mysql');
const membership = require('../../backend/lib/employer-membership');

let server;
let base;
const created = [];
const PASSWORD = 'TestPass123!';

async function api(pathname, options = {}) {
  const response = await fetch(base + pathname, options);
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: response.status, body };
}
const json = (method, body, token) => ({
  method,
  headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  body: body === undefined ? undefined : JSON.stringify(body),
});

test.before(async () => {
  await mongo.connect();
  const app = createApp();
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

test.after(async () => {
  for (const id of created) {
    await queryAll('DELETE FROM employer_invitations WHERE employer_user_id = ? OR invited_by = ?', [id, id]).catch(() => {});
    await queryAll('DELETE FROM employer_members WHERE member_user_id = ? OR employer_user_id = ?', [id, id]).catch(() => {});
    await queryAll('DELETE FROM app_sessions WHERE user_id = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM app_users WHERE id = ?', [id]).catch(() => {});
  }
  if (server.closeAllConnections) server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await mongo.close();
  await pool.end();
});

async function ownerToken() {
  const email = `invite-${crypto.randomBytes(5).toString('hex')}@huntyourtrack.test`;
  const hash = await bcrypt.hash(PASSWORD, 4);
  const result = await queryAll(
    'INSERT INTO accounts (uuid, username, email, password_hash, full_name, role) VALUES (?, ?, ?, ?, ?, ?)',
    [crypto.randomUUID(), await uniqueUsername(email), email, hash, 'Invite Code Owner', 'employer']
  );
  created.push(result.insertId);
  await membership.ensureOwnerSeat(result.insertId);
  const login = await api('/auth/login', json('POST', { email, password: PASSWORD }));
  assert.equal(login.status, 200, JSON.stringify(login.body));
  return login.body.token;
}

const tokenOf = (body) => String((body && body.acceptUrl) || '').split('token=')[1];

test('a cancelled invitation answers INVITATION_GONE, never a quiz', async () => {
  const token = await ownerToken();
  const issued = await api('/employers/invitations', json('POST', { email: 'cancelled@huntyourtrack.test', role: 'screener' }, token));
  assert.equal(issued.status, 201, JSON.stringify(issued.body));
  const revoked = await api(`/employers/invitations/${issued.body.invitation.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
  assert.equal(revoked.status, 200, JSON.stringify(revoked.body));

  const open = await api(`/invitations/open?token=${tokenOf(issued.body)}`);
  assert.equal(open.status, 410);
  assert.equal(open.body.code, 'INVITATION_GONE');
  assert.match(open.body.error, /cancelled this invitation/);
  assert.doesNotMatch(JSON.stringify(open.body), /quiz/i, 'a cancelled invitation must not mention a quiz');
  assert.match(open.body.fix, /Team section/);
});

test('a used invitation answers INVITATION_GONE, and the person is told to sign in', async () => {
  const token = await ownerToken();
  const issued = await api('/employers/invitations', json('POST', { email: 'used@huntyourtrack.test', role: 'screener' }, token));
  assert.equal(issued.status, 201, JSON.stringify(issued.body));
  const accepted = await api('/invitations/accept', json('POST', { token: tokenOf(issued.body), name: 'Used Link', password: 'UsedPass2026!' }));
  assert.equal(accepted.status, 201, JSON.stringify(accepted.body));
  created.push(accepted.body.created === true ? Number((await queryAll('SELECT id FROM app_users WHERE email = ?', ['used@huntyourtrack.test']))[0].id) : 0);

  const open = await api(`/invitations/open?token=${tokenOf(issued.body)}`);
  assert.equal(open.status, 410);
  assert.equal(open.body.code, 'INVITATION_GONE');
  assert.match(open.body.error, /already been used/);
  assert.match(open.body.fix, /sign in/i);
  assert.doesNotMatch(JSON.stringify(open.body), /quiz/i);
});

test('a token that matches nothing is a 404, and a retired endpoint keeps its 410 with the neutral code', async () => {
  const unknown = await api('/invitations/open?token=000000000000000000000000000000000000000000000000');
  assert.equal(unknown.status, 404);
  assert.equal(unknown.body.code, 'NOT_FOUND');

  const token = await ownerToken();
  const retired = await api('/opportunities/apply', json('POST', {}, token));
  assert.equal(retired.status, 410, 'the retired endpoint keeps its status: callers branch on it');
  assert.equal(retired.body.code, 'GONE', 'a retired endpoint is gone, and is not a quiz either');
  assert.doesNotMatch(JSON.stringify(retired.body), /quiz/i);
});
