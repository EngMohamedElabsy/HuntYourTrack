'use strict';
/**
 * A conversation between two students is not in the administrator's default list.
 *
 * Every other category is triage the platform is part of: an employer, a provider, the platform
 * itself. A peer conversation is between the two people in it, so the admin's list leaves it out -
 * as a predicate in the query, so the rows are never sent, not as a filter in the page.
 *
 * A thread carrying a report comes back whichever category it is, because a report is what makes it
 * the platform's business.
 *
 * Needs MySQL; tests/run-api-if-databases.js runs it when a database answers.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { uniqueUsername } = require('../../backend/lib/accounts');
const { ADMIN_SCOPES } = require('../../backend/lib/admin-scopes');

const { createApp } = require('../../backend/app');
const mongo = require('../../backend/db/mongo');
const { pool, queryAll } = require('../../backend/db/mysql');
const { currentAdminHeadId } = require('../support/admin-head');

let server;
let base;
const created = [];

async function api(path, options = {}) {
  const response = await fetch(base + path, options);
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: response.status, body };
}

async function makeUser(role = 'student', scopes = ADMIN_SCOPES) {
  const email = `threads-${role}-${crypto.randomBytes(4).toString('hex')}@huntyourtrack.test`;
  const password = 'TestPass123!';
  const hash = await bcrypt.hash(password, 4);
  const adminHeadId = role === 'admin' ? await currentAdminHeadId() : null;
  const result = await queryAll(
    'INSERT INTO accounts (uuid, username, email, password_hash, full_name, role, admin_head_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [crypto.randomUUID(), await uniqueUsername(email), email, hash, `Threads ${role}`, role, adminHeadId]
  );
  const id = result.insertId;
  if (role === 'admin') {
    for (const scope of scopes) {
      await queryAll('INSERT IGNORE INTO admin_scopes (account_id, scope) VALUES (?, ?)', [id, scope]);
    }
  }
  created.push(id);
  const login = await api('/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200, `login failed: ${JSON.stringify(login.body)}`);
  const row = await queryAll('SELECT uuid FROM accounts WHERE id = ?', [id]);
  return { id, uuid: row[0].uuid, token: login.body.token };
}

const auth = (user) => ({ Authorization: `Bearer ${user.token}` });

async function openThread(user, body) {
  const response = await api('/threads', {
    method: 'POST', headers: { ...auth(user), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  assert.ok([200, 201].includes(response.status), `opening a thread failed: ${JSON.stringify(response.body)}`);
  return response.body.thread || response.body;
}

test.before(async () => {
  await mongo.connect();
  const app = createApp();
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

test.after(async () => {
  for (const id of created) {
    const threads = await queryAll('SELECT id FROM message_threads WHERE created_by = ? OR participant_a = ? OR participant_b = ?', [id, id, id]).catch(() => []);
    for (const thread of threads) {
      await queryAll('DELETE FROM messages WHERE thread_id = ?', [thread.id]).catch(() => {});
      await queryAll('DELETE FROM message_threads WHERE id = ?', [thread.id]).catch(() => {});
    }
    await queryAll('DELETE FROM app_sessions WHERE user_id = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM admin_scopes WHERE account_id = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM app_users WHERE id = ?', [id]).catch(() => {});
  }
  if (server.closeAllConnections) server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await mongo.close();
  await pool.end();
});

test('the admin list leaves out a student-to-student conversation and keeps the rest', async () => {
  const admin = await makeUser('admin');
  const salma = await makeUser('student');
  const yara = await makeUser('student');

  const peer = await openThread(salma, { category: 'student_peer', participantId: yara.uuid, message: 'about the assignment' });
  const support = await openThread(salma, { category: 'support', message: 'I need help with my account' });
  const peerId = peer.id || peer.threadId;
  const supportId = support.id || support.threadId;

  const adminList = await api('/threads', { headers: auth(admin) });
  assert.equal(adminList.status, 200);
  const ids = adminList.body.threads.map((t) => t.id);
  assert.ok(ids.includes(supportId), 'the admin keeps a support conversation');
  assert.ok(!ids.includes(peerId), 'a student-to-student conversation is not in the admin list');

  /* The people in it still see it: the exclusion is about the admin's list, not the conversation. */
  const salmaList = await api('/threads', { headers: auth(salma) });
  assert.ok(salmaList.body.threads.some((t) => t.id === peerId), 'a participant still sees their own conversation');
  const yaraList = await api('/threads', { headers: auth(yara) });
  assert.ok(yaraList.body.threads.some((t) => t.id === peerId), 'the other participant sees it too');
});

test('a seat without the scope that opens the desk queue is not offered its threads', async () => {
  /* The list used to be built from routed_to alone, so a seat holding only view_numbers was shown
     every support conversation and then refused when it opened one: the console offered a row the
     read answers 403 to. The list now asks mayReadThread, the same function the read asks, so the
     two cannot disagree. */
  const supportSeat = await makeUser('admin');
  const numbersSeat = await makeUser('admin', ['view_numbers']);
  const salma = await makeUser('student');

  const support = await openThread(salma, { category: 'support', message: 'I need help with my account' });
  const supportId = support.id || support.threadId;

  const seatList = await api('/threads', { headers: auth(numbersSeat) });
  assert.equal(seatList.status, 200);
  assert.ok(!seatList.body.threads.some((t) => t.id === supportId),
    'the list does not offer a desk conversation this seat cannot open');

  const read = await api(`/threads/${supportId}`, { headers: auth(numbersSeat) });
  assert.equal(read.status, 403, 'and the read refuses it, which is what the list now agrees with');

  const supportList = await api('/threads', { headers: auth(supportSeat) });
  assert.ok(supportList.body.threads.some((t) => t.id === supportId),
    'the seat that answers support still sees it, so nothing was taken away from the desk');
});

test('a reported conversation comes back to the admin whatever its category', async () => {
  const admin = await makeUser('admin');
  const salma = await makeUser('student');
  const yara = await makeUser('student');

  const peer = await openThread(salma, { category: 'student_peer', participantId: yara.uuid, message: 'hello' });
  const peerId = peer.id || peer.threadId;

  /* Nothing writes a report onto a peer conversation today: POST /reports opens its own thread
     with the report on it. This sets the marker directly so the rule itself is covered - the day a
     reporting flow writes it, the conversation comes back without another change here. */
  const report = await queryAll(
    "INSERT INTO reports (reporter_id, entity_type, entity_id, reason) VALUES (?, 'message', ?, 'other')",
    [salma.id, peerId]
  );
  await queryAll('UPDATE message_threads SET report_id = ? WHERE id = ?', [report.insertId, peerId]);

  const adminList = await api('/threads', { headers: auth(admin) });
  assert.ok(adminList.body.threads.some((t) => t.id === peerId), 'a reported conversation is the admin\'s business');
  await queryAll('DELETE FROM reports WHERE id = ?', [report.insertId]).catch(() => {});
});
