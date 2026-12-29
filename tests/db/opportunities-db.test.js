'use strict';
/**
 * The opportunity list against real MySQL and MongoDB.
 *
 *   npm test   (runs when both databases answer; tests/run-api-if-databases.js
 *               checks the ports first and skips the file when they do not)
 *
 * Three things are checked, in the order a person meets them:
 *   - the list the API answers carries the same count as the documents in MongoDB
 *   - a pending employer posting is not in it, an approved one is
 *   - the refusals hold: a student cannot post, an employer cannot read the queue,
 *     and the queue needs a session
 *
 * Accounts are made through the real register endpoint and removed afterwards.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const { createApp } = require('../../backend/app');
const mongo = require('../../backend/db/mongo');
const { ADMIN_SCOPES } = require('../../backend/lib/admin-scopes');
const { currentAdminHeadId } = require('../support/admin-head');
const { pool, queryAll } = require('../../backend/db/mysql');

let server;
let base;
const emails = [];
const postingIds = [];
const applicationIds = [];
const accountIds = [];

async function call(path, options = {}) {
  const response = await fetch(base + path, options);
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

async function account(role) {
  const email = `opps-${role}-${crypto.randomBytes(4).toString('hex')}@huntyourtrack.test`;
  const password = 'TestPass123!';
  const created = await call('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, name: `Test ${role}`, role: role === 'admin' ? 'student' : role }),
  });
  assert.equal(created.status, 201, `register ${role}: ${JSON.stringify(created.body)}`);
  emails.push(email);
  if (role === 'admin') {
    // Admins are only ever provisioned, so the account is promoted directly - and, like every
    // administrator either seed creates, it holds the seven scopes from backend/lib/admin-scopes.js.
    // An account holding no scopes is refused by the admin routes, which is the rule US430 holds.
    /* 051 allows one head administrator: a second one is refused unless it reports to the head. */
    await queryAll('UPDATE accounts SET role = ?, admin_head_id = ? WHERE email = ?', ['admin', await currentAdminHeadId(), email]);
    const promoted = await queryAll('SELECT id FROM app_users WHERE email = ?', [email]);
    for (const scope of ADMIN_SCOPES) {
      await queryAll('INSERT IGNORE INTO admin_scopes (account_id, scope) VALUES (?, ?)', [promoted[0].id, scope]);
    }
  }
  const login = await call('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200, `login ${role}`);
  assert.equal(login.body.user.role, role, `${role} account has the ${role} role`);
  return { token: login.body.token, email };
}

function live(rows, now = Date.now()) {
  return rows.filter((row) => !row.deadline || new Date(`${row.deadline}T23:59:59`).getTime() >= now);
}

test.before(async () => {
  await mongo.connect();
  const app = createApp();
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

test.after(async () => {
  for (const id of applicationIds) await queryAll('DELETE FROM applications WHERE id = ?', [id]);
  for (const id of postingIds) await queryAll('DELETE FROM employer_postings WHERE posting_id = ?', [id]);
  for (const id of accountIds) await queryAll('DELETE FROM accounts WHERE id = ?', [id]);
  for (const email of emails) await queryAll('DELETE FROM app_users WHERE email = ?', [email]);
  await new Promise((resolve) => server.close(resolve));
  await mongo.close();
  await pool.end();
});

test('the list answers the same count as the documents in MongoDB', async () => {
  // The first call also warms the document side: getMongoDb seeds the collection
  // from database/nosql when it is empty, so ask for the list before counting.
  const first = await call('/opportunities?limit=1');
  assert.equal(first.status, 200);
  const db = mongo.getDb();
  assert.ok(db, 'MongoDB has to be connected for this suite');
  const documents = await db.collection('opportunities').find({}).toArray();
  assert.ok(documents.length > 0, 'the catalogue mirror should have seeded the collection');
  // Approved employer postings join the same list, so the expected count is the live
  // documents plus whatever is approved in employer_postings at this moment.
  const approved = await queryAll("SELECT COUNT(*) AS total FROM employer_postings WHERE status IN ('approved_permanent','approved_once')");
  const again = await call('/opportunities?limit=1');
  assert.equal(again.status, 200);
  assert.equal(again.body.totalCatalogue, live(documents).length, 'catalogue count matches the live MongoDB rows');
  assert.equal(again.body.totalPostings, Number(approved[0].total), 'posting count matches approved SQL rows');
  assert.equal(again.body.total, again.body.totalCatalogue + again.body.totalPostings,
    'the response total is the sum of the two sources');
});

test('a pending posting is hidden, an approved one is listed, and the refusals hold', async () => {
  const employer = await account('employer');
  const admin = await account('admin');
  const student = await account('student');
  const json = (token) => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${token}` });
  const title = `DB test posting ${Date.now()}`;

  const created = await call('/opportunities', {
    method: 'POST',
    headers: json(employer.token),
    body: JSON.stringify({ title, org: 'DB Test Employer', kind: 'internship', deadline: '2027-08-31', location: 'Cairo' }),
  });
  assert.equal(created.status, 201);
  const id = created.body.posting.id;
  postingIds.push(id);
  assert.equal(created.body.posting.approval.status, 'pending');

  const hidden = await call(`/opportunities?q=${encodeURIComponent(title)}`);
  assert.equal(hidden.body.opportunities.some((o) => o.id === id), false, 'a pending posting is not in the list');

  const queue = await call('/approvals', { headers: json(admin.token) });
  assert.equal(queue.status, 200);
  assert.ok(queue.body.pending.some((p) => p.id === id), 'the admin queue holds the posting');

  const approved = await call(`/approvals/${id}`, { method: 'PATCH', headers: json(admin.token), body: JSON.stringify({ decision: 'approved_once' }) });
  assert.equal(approved.status, 200);
  const shown = await call(`/opportunities?q=${encodeURIComponent(title)}`);
  assert.ok(shown.body.opportunities.some((o) => o.id === id), 'an approved posting is in the list the page reads');

  assert.equal((await call('/opportunities', { method: 'POST', headers: json(student.token), body: JSON.stringify({ title: 'student post' }) })).status, 403);
  assert.equal((await call('/approvals')).status, 401);
  assert.equal((await call('/approvals', { headers: json(employer.token) })).status, 403);
  assert.equal((await call(`/approvals/${id}`, { method: 'PATCH', headers: json(admin.token), body: JSON.stringify({ decision: 'maybe' }) })).status, 400);
});

test('an application to a posting accepts the type it stores, and the older spellings still work', async () => {
  const employer = await account('employer');
  const admin = await account('admin');
  const first = await account('student');
  const second = await account('student');
  const json = (token) => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${token}` });

  const created = await call('/opportunities', {
    method: 'POST',
    headers: json(employer.token),
    body: JSON.stringify({ title: `Apply test posting ${Date.now()}`, org: 'DB Test Employer', kind: 'internship', deadline: '2027-08-31', location: 'Cairo' }),
  });
  assert.equal(created.status, 201);
  const id = created.body.posting.id;
  postingIds.push(id);
  assert.equal((await call(`/approvals/${id}`, { method: 'PATCH', headers: json(admin.token), body: JSON.stringify({ decision: 'approved_permanent' }) })).status, 200);

  /* The type the route stores, named by the caller. This answered 400 before, which is what made a
     reader conclude there was no write route for an employer posting. */
  const named = await call('/applications', { method: 'POST', headers: json(first.token), body: JSON.stringify({ targetType: 'posting', id, coverNote: 'named the type' }) });
  assert.equal(named.status, 201, JSON.stringify(named.body));
  assert.equal(named.body.application.targetType, 'posting');

  /* The spelling the employer page sends today, kept so the page that works keeps working. */
  const legacy = await call('/applications', { method: 'POST', headers: json(second.token), body: JSON.stringify({ targetType: 'internship', id, coverNote: 'the page spelling' }) });
  assert.equal(legacy.status, 201, JSON.stringify(legacy.body));
  assert.equal(legacy.body.application.targetType, 'posting');

  const rows = await queryAll('SELECT user_id, target_type, posting_id, cover_note FROM applications WHERE posting_id = ? ORDER BY id', [id]);
  assert.equal(rows.length, 2);
  assert.deepStrictEqual(rows.map((r) => r.target_type), ['posting', 'posting']);
  assert.deepStrictEqual(rows.map((r) => r.cover_note), ['named the type', 'the page spelling']);

  assert.equal((await call('/applications', { method: 'POST', headers: json(first.token), body: JSON.stringify({ targetType: 'posting', id: 'no-such-posting' }) })).status, 404);
  assert.equal((await call('/applications', { method: 'POST', headers: json(first.token), body: JSON.stringify({ targetType: 'nonsense', id }) })).status, 400);
});

test('a withdrawn application stays on the employer record and refuses a decision', async () => {
  const employer = await account('employer');
  const admin = await account('admin');
  const student = await account('student');
  const json = (token) => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${token}` });

  const created = await call('/opportunities', {
    method: 'POST',
    headers: json(employer.token),
    body: JSON.stringify({ title: `Withdraw test posting ${Date.now()}`, org: 'DB Test Employer', kind: 'internship', deadline: '2027-08-31', location: 'Cairo' }),
  });
  const id = created.body.posting.id;
  postingIds.push(id);
  assert.equal((await call(`/approvals/${id}`, { method: 'PATCH', headers: json(admin.token), body: JSON.stringify({ decision: 'approved_permanent' }) })).status, 200);

  const applied = await call('/applications', { method: 'POST', headers: json(student.token), body: JSON.stringify({ targetType: 'posting', id, coverNote: 'then take it back' }) });
  assert.equal(applied.status, 201);
  const applicationId = applied.body.application.id;

  /* The student takes it back through the same status route the page now offers a control for. */
  const withdrawn = await call(`/applications/${applicationId}/status`, { method: 'PATCH', headers: json(student.token), body: JSON.stringify({ status: 'withdrawn' }) });
  assert.equal(withdrawn.status, 200);

  /* The employer keeps the record and loses the decision: the row is there, the controls are not,
     and the route refuses one even if a client asks anyway. */
  const list = await call('/employer/applicants', { headers: json(employer.token) });
  const row = list.body.applicants.find((a) => a.id === applicationId);
  assert.ok(row, 'a withdrawn application stays on the employer record');
  assert.equal(row.status, 'withdrawn');
  assert.equal(list.body.counts.withdrawn >= 1, true);

  const decision = await call(`/employer/applicants/${applicationId}`, { method: 'PATCH', headers: json(employer.token), body: JSON.stringify({ status: 'accepted' }) });
  assert.equal(decision.status, 409);
  assert.match(decision.body.error, /withdrew this application/);

  const rows = await queryAll('SELECT status FROM applications WHERE id = ?', [applicationId]);
  assert.deepStrictEqual(rows.map((r) => r.status), ['withdrawn'], 'the refused decision changed nothing');
});

test('a deleted student stays on the employer applicant list as a dated tombstone', async () => {
  const employer = await account('employer');
  const admin = await account('admin');
  const student = await account('student');
  const json = (token) => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${token}` });

  const created = await call('/opportunities', {
    method: 'POST',
    headers: json(employer.token),
    body: JSON.stringify({ title: `Deleted applicant test ${Date.now()}`, org: 'DB Test Employer', kind: 'internship', deadline: '2027-08-31', location: 'Cairo' }),
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const postingId = created.body.posting.id;
  postingIds.push(postingId);
  assert.equal((await call(`/approvals/${postingId}`, { method: 'PATCH', headers: json(admin.token), body: JSON.stringify({ decision: 'approved_permanent' }) })).status, 200);

  const applied = await call('/applications', {
    method: 'POST',
    headers: json(student.token),
    body: JSON.stringify({ targetType: 'posting', id: postingId, coverNote: 'application kept after deletion' }),
  });
  assert.equal(applied.status, 201, JSON.stringify(applied.body));
  const applicationId = applied.body.application.id;
  applicationIds.push(applicationId);
  const studentRows = await queryAll('SELECT id FROM accounts WHERE email = ?', [student.email]);
  assert.equal(studentRows.length, 1);
  accountIds.push(studentRows[0].id);

  const before = await call('/employer/applicants', { headers: json(employer.token) });
  const beforeRow = before.body.applicants.find((a) => a.id === applicationId);
  assert.ok(beforeRow, 'the employer sees the application before account deletion');
  assert.equal(beforeRow.accountStatus, 'active');
  assert.equal(beforeRow.accountDeletedAt, null);

  const deleted = await call('/auth/account', {
    method: 'DELETE',
    headers: json(student.token),
    body: JSON.stringify({ confirm: 'DELETE', password: 'TestPass123!' }),
  });
  assert.equal(deleted.status, 200, JSON.stringify(deleted.body));
  assert.equal(deleted.body.kept.applications, 1);

  const after = await call('/employer/applicants', { headers: json(employer.token) });
  const afterRow = after.body.applicants.find((a) => a.id === applicationId);
  assert.ok(afterRow, 'the employer still sees the application after account deletion');
  assert.equal(afterRow.name, 'Deleted account');
  assert.equal(afterRow.accountStatus, 'deleted');
  assert.ok(afterRow.accountDeletedAt, 'the employer read includes the account deletion time');
  assert.ok(Number.isFinite(Date.parse(afterRow.accountDeletedAt)));
  const keptApplications = await queryAll('SELECT id FROM applications WHERE id = ?', [applicationId]);
  assert.deepStrictEqual(keptApplications.map((r) => r.id), [applicationId]);
});
