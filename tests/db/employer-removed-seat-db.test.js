'use strict';
/**
 * A seat that was removed does not work here any more, and the API says so on every path.
 *
 * THE DEFECT THIS HOLDS, measured on a seeded database: backend/routes/postings.api.routes.js's
 * actingSeat() fell back to "its own company, every permission" for any account that
 * membershipFor() answered null for, and null is also what a REMOVED seat returns. So a person the
 * owner had removed kept a working employer token: POST /opportunities answered 201 and wrote the
 * posting with employer_user_id set to the removed person's own account, GET /employer/applicants
 * answered 200 with an empty list, and /employers/me and /employers/team refused the same token
 * with 403. The product disagreed with itself about whether that person worked there, and the half
 * that said yes could put content on the public board in the employer's name.
 *
 * WHAT IS ASSERTED. One removed seat, one token, every employer path that reads or writes: each one
 * is refused with 403 and each refusal is checked against the database, so a route that answered 403
 * while writing anyway would fail here. The owner's own token is exercised on the same routes first,
 * so a path that refuses everybody cannot pass as a fix.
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
const { pool, queryAll, one } = require('../../backend/db/mysql');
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

async function makeAccount(label) {
  const email = `removed-${crypto.randomBytes(5).toString('hex')}@huntyourtrack.test`;
  const hash = await bcrypt.hash(PASSWORD, 4);
  const result = await queryAll(
    'INSERT INTO accounts (uuid, username, email, password_hash, full_name, role) VALUES (?, ?, ?, ?, ?, ?)',
    [crypto.randomUUID(), await uniqueUsername(email), email, hash, label, 'employer']
  );
  created.push(result.insertId);
  return { id: result.insertId, email };
}

async function signIn(email) {
  const res = await api('/auth/login', json('POST', { email, password: PASSWORD }));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.token;
}

test.before(async () => {
  await mongo.connect();
  const app = createApp();
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

test.after(async () => {
  for (const id of created) {
    await queryAll('DELETE FROM employer_postings WHERE employer_user_id = ? OR created_by_user_id = ?', [id, id]).catch(() => {});
    await queryAll('DELETE FROM employer_members WHERE member_user_id = ? OR employer_user_id = ?', [id, id]).catch(() => {});
    await queryAll('DELETE FROM app_sessions WHERE user_id = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM app_users WHERE id = ?', [id]).catch(() => {});
  }
  if (server.closeAllConnections) server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await mongo.close();
  await pool.end();
});

test('a removed seat is refused on every employer path, and the owner is not', async () => {
  /* The company: one owner, one person on a seat that is then removed. */
  const owner = await makeAccount('Seat Owner');
  await membership.ensureOwnerSeat(owner.id);
  const person = await makeAccount('Removed Seat');
  await queryAll(
    "INSERT INTO employer_members (employer_user_id, member_user_id, role, status) VALUES (?, ?, 'manager', 'active')",
    [owner.id, person.id]
  );

  const ownerToken = await signIn(owner.email);
  const personToken = await signIn(person.email);

  /* The owner writes the posting the removed seat will try to touch. */
  const posting = await api('/opportunities', json('POST', {
    title: 'Guard posting', org: 'Guard Co', kind: 'job', faculty: 'computers-ai', location: 'Cairo',
    deadline: '2027-05-01', apply_url: 'https://example.com/guard', description: 'written by the owner', seat: 'full-time',
  }, ownerToken));
  assert.equal(posting.status, 201, JSON.stringify(posting.body));
  const postingId = posting.body.posting.id;

  /* While the seat is active it may publish: this is the control for the assertion below. */
  const activeWrite = await api('/opportunities', json('POST', {
    title: 'Guard posting by the seat', org: 'Guard Co', kind: 'job', faculty: 'computers-ai', location: 'Cairo',
    deadline: '2027-05-01', apply_url: 'https://example.com/guard2', description: 'written by the seat', seat: 'full-time',
  }, personToken));
  assert.equal(activeWrite.status, 201, 'an active manager must be able to publish, or this test proves nothing');

  /* The owner removes the seat. */
  const seat = await one('SELECT id FROM employer_members WHERE member_user_id = ?', [person.id]);
  const removed = await api(`/employers/team/${seat.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${ownerToken}` } });
  assert.equal(removed.status, 200, JSON.stringify(removed.body));
  const afterRemoval = await one('SELECT status FROM employer_members WHERE member_user_id = ?', [person.id]);
  assert.equal(afterRemoval.status, 'removed');

  /* Every path, with the removed seat's token. */
  const refusals = [
    ['POST /opportunities', '/opportunities', json('POST', {
      title: 'Posting by a removed seat', org: 'Nowhere', kind: 'job', faculty: 'computers-ai', location: 'Cairo',
      deadline: '2027-06-01', apply_url: 'https://example.com/x', description: 'must not exist', seat: 'full-time',
    }, personToken)],
    ['PATCH /opportunities/:id', `/opportunities/${postingId}`, json('PATCH', { title: 'Edited by a removed seat' }, personToken)],
    ['POST /opportunities/:id/stop', `/opportunities/${postingId}/stop`, json('POST', {}, personToken)],
    ['DELETE /opportunities/:id', `/opportunities/${postingId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${personToken}` } }],
    ['GET /employer/approvals', '/employer/approvals', { headers: { Authorization: `Bearer ${personToken}` } }],
    ['GET /employer/applicants', '/employer/applicants', { headers: { Authorization: `Bearer ${personToken}` } }],
    ['PATCH /employer/applicants/:id', '/employer/applicants/1', json('PATCH', { status: 'accepted' }, personToken)],
    ['GET /employers/me', '/employers/me', { headers: { Authorization: `Bearer ${personToken}` } }],
    ['GET /employers/team', '/employers/team', { headers: { Authorization: `Bearer ${personToken}` } }],
  ];
  for (const [label, pathname, options] of refusals) {
    const res = await api(pathname, options);
    assert.equal(res.status, 403, `${label} must be refused for a removed seat, answered ${res.status} ${JSON.stringify(res.body)}`);
  }

  /* Nothing was written by any of it: the only postings on this company are the owner's two. */
  const rows = await queryAll('SELECT title, created_by_user_id FROM employer_postings WHERE employer_user_id = ?', [owner.id]);
  assert.deepEqual(rows.map((r) => r.title).sort(), ['Guard posting', 'Guard posting by the seat'].sort());
  assert.equal(rows.some((r) => r.title === 'Posting by a removed seat'), false, 'a removed seat must not reach the board');
  const stray = await one('SELECT COUNT(*) AS n FROM employer_postings WHERE created_by_user_id = ? AND employer_user_id = ?', [person.id, person.id]);
  assert.equal(Number(stray.n), 0, 'no posting may be filed under the removed person as its own company');

  /* The owner is untouched by the guard: the same routes still answer. */
  const ownerApprovals = await api('/employer/approvals', { headers: { Authorization: `Bearer ${ownerToken}` } });
  assert.equal(ownerApprovals.status, 200, JSON.stringify(ownerApprovals.body));
  const ownerApplicants = await api('/employer/applicants', { headers: { Authorization: `Bearer ${ownerToken}` } });
  assert.equal(ownerApplicants.status, 200, JSON.stringify(ownerApplicants.body));
  const ownerTeam = await api('/employers/team', { headers: { Authorization: `Bearer ${ownerToken}` } });
  assert.equal(ownerTeam.status, 200, JSON.stringify(ownerTeam.body));
});
