'use strict';
/**
 * One conversation per person with the platform, including the conversations that predate the key.
 *
 *   POST /api/v1/threads  with no participant -> the person's platform conversation
 *
 * Two rows for one conversation is what the messages page draws twice: same person, no second
 * participant, one with pair_key 'platform:<id>' and one with no key at all (written before
 * 033/034, or left unkeyed by a merge nobody did). The route folds the unkeyed row into the keyed
 * one, or adopts it when it is the only row there is - and neither of those may lose a message,
 * reorder one, or touch a conversation between two accounts. Runs behind
 * tests/run-api-if-databases.js, which skips it when MySQL is not up.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const mongo = require('../backend/db/mongo');
const { queryAll, one } = require('../backend/db/mysql');
const { createApp } = require('../backend/app');

let server;
let base;
const createdUsers = [];

async function api(pathname, options = {}) {
  const res = await fetch(base + pathname, options);
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch (err) { body = text; }
  return { status: res.status, body };
}

function authHeaders(user) {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${user.token}` };
}

async function register() {
  const email = `thread-fold-${crypto.randomBytes(4).toString('hex')}@huntyourtrack.test`;
  const res = await api('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Thread Fold', email, password: 'TestPass123!' }),
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const rows = await queryAll('SELECT id FROM app_users WHERE email = ?', [email]);
  assert.equal(rows.length, 1, 'the account is a row in app_users');
  createdUsers.push({ id: rows[0].id });
  return { token: res.body.token, id: rows[0].id, email };
}

/** a conversation the way the database held it before the key existed */
async function legacyThread(userId, text, at) {
  const id = `legacy-${crypto.randomBytes(6).toString('hex')}`;
  await queryAll(
    `INSERT INTO message_threads (id, subject, category, routed_to, status, created_by, participant_a, participant_b, pair_key, message_count, last_message_at)
     VALUES (?, 'Message to the HuntYourTrack team', 'support', 'admin', 'open', ?, ?, NULL, NULL, 1, ?)`,
    [id, userId, userId, at]
  );
  await queryAll(
    'INSERT INTO messages (thread_id, sender_id, sender_role, body, created_at) VALUES (?, ?, ?, ?, ?)',
    [id, userId, 'student', text, at]
  );
  return id;
}

const send = (user, text) => api('/threads', {
  method: 'POST',
  headers: authHeaders(user),
  body: JSON.stringify({ category: 'student_admin', subject: 'Message to the HuntYourTrack team', text }),
});

test.before(async () => {
  await mongo.connect();
  const app = createApp();
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

test.after(async () => {
  for (const { id } of createdUsers) {
    const threads = await queryAll('SELECT id FROM message_threads WHERE participant_a = ?', [id]).catch(() => []);
    for (const t of threads) await queryAll('DELETE FROM messages WHERE thread_id = ?', [t.id]).catch(() => {});
    await queryAll('DELETE FROM message_threads WHERE participant_a = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM app_sessions WHERE user_id = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM app_users WHERE id = ?', [id]).catch(() => {});
  }
  if (server) {
    if (server.closeAllConnections) server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  await mongo.close().catch(() => {});
});

test('a conversation written before the key existed is adopted, not duplicated', async () => {
  const user = await register();
  const legacy = await legacyThread(user.id, 'a message from before the key', '2026-12-01 09:00:00');

  const res = await send(user, 'the first message after the change');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.reused, true, 'the old conversation is reused, not a new one created');
  assert.equal(res.body.thread.id, legacy, 'the row that comes back is the row that was there');

  const rows = await queryAll('SELECT id, pair_key FROM message_threads WHERE participant_a = ?', [user.id]);
  assert.equal(rows.length, 1, `one conversation for one person, got ${JSON.stringify(rows)}`);
  assert.equal(rows[0].pair_key, `platform:${user.id}`, 'the old row now carries the key it should have had');
  const messages = await queryAll('SELECT body FROM messages WHERE thread_id = ? ORDER BY created_at ASC, id ASC', [legacy]);
  assert.deepEqual(messages.map((m) => m.body), ['a message from before the key', 'the first message after the change'],
    'the old message is still there and the new one is after it');
});

test('a keyed conversation and an unkeyed one for the same person become one, with every message', async () => {
  const user = await register();
  const first = await send(user, 'the keyed conversation starts here');
  assert.ok(first.status === 200 || first.status === 201, JSON.stringify(first.body));
  const keyed = first.body.thread.id;

  const legacy = await legacyThread(user.id, 'and this was written before the key', '2026-12-01 09:00:00');
  assert.notEqual(legacy, keyed);

  const before = await queryAll('SELECT id FROM message_threads WHERE participant_a = ?', [user.id]);
  assert.equal(before.length, 2, 'the two rows are what the page draws twice');

  const second = await send(user, 'a message after both rows existed');
  assert.equal(second.status, 200, JSON.stringify(second.body));
  assert.equal(second.body.thread.id, keyed, 'the keyed conversation is the one that survives');

  const after = await queryAll('SELECT id, message_count FROM message_threads WHERE participant_a = ?', [user.id]);
  assert.equal(after.length, 1, `one conversation left, got ${JSON.stringify(after)}`);
  assert.equal(after[0].id, keyed);
  assert.equal(Number(after[0].message_count), 3, 'the counter is the number of messages that are there');

  const messages = await queryAll('SELECT body FROM messages WHERE thread_id = ? ORDER BY created_at ASC, id ASC', [keyed]);
  assert.deepEqual(messages.map((m) => m.body), [
    'and this was written before the key',
    'the keyed conversation starts here',
    'a message after both rows existed',
  ], 'every message survives, in the order it was written');
});

test('sending twice folds once and creates nothing the second time', async () => {
  const user = await register();
  const first = await send(user, 'one');
  const keyed = first.body.thread.id;
  await legacyThread(user.id, 'old', '2026-12-01 09:00:00');

  const second = await send(user, 'two');
  assert.equal(second.body.thread.id, keyed);
  const third = await send(user, 'three');
  assert.equal(third.body.thread.id, keyed);

  const rows = await queryAll('SELECT id, message_count FROM message_threads WHERE participant_a = ?', [user.id]);
  assert.equal(rows.length, 1, 'still one conversation');
  assert.equal(Number(rows[0].message_count), 4, 'one legacy message and three sent');
});

test('a conversation between two accounts is left alone', async () => {
  const student = await register();
  const other = await register();
  const pair = await api('/threads', {
    method: 'POST',
    headers: authHeaders(student),
    body: JSON.stringify({ category: 'student_employer', participantEmail: other.email, subject: 'About the role', text: 'hello' }),
  });
  assert.ok(pair.status === 200 || pair.status === 201, JSON.stringify(pair.body));
  const pairId = pair.body.thread.id;

  const legacy = await legacyThread(student.id, 'support, from before the key', '2026-12-01 09:00:00');
  const support = await send(student, 'a support message beside the pair thread');
  assert.equal(support.body.thread.id === legacy, true, 'the support message goes to the adopted support row');

  const pairRow = await one('SELECT id, pair_key FROM message_threads WHERE id = ?', [pairId]);
  assert.ok(pairRow, 'the pair conversation is still there');
  assert.equal(pairRow.pair_key, [student.id, other.id].sort((a, b) => a - b).join(':'), 'and still carries its own key');
});
