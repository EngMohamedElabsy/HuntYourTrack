'use strict';
/**
 * A bell that cannot be written takes its message with it, and the bells already written for the
 * same message go too.
 *
 *   POST /api/v1/messages  -> 500 when the second notification insert fails
 *   messages               -> no row for that thread, and the counter has not moved
 *   notifications          -> no row for the recipient whose insert SUCCEEDED before the failure
 *
 * The last line is the point of the file. A rollback that only undoes the failed insert leaves the
 * first recipient holding a bell for a message nobody can read, and nothing else in the suite makes
 * that happen: the failure has to be forced, which is done here by wrapping the pool's connections
 * for the length of one request and throwing on the second INSERT INTO notifications.
 *
 * Runs behind tests/run-api-if-databases.js, which skips it when MySQL is not up.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const { pool, queryAll, one } = require('../backend/db/mysql');
const { createApp } = require('../backend/app');

let server;
let base;
const created = { users: [], threads: [] };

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

async function register(role) {
  const email = `bell-rollback-${crypto.randomBytes(4).toString('hex')}@huntyourtrack.test`;
  const res = await api('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Bell Rollback', email, password: 'TestPass123!' }),
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const rows = await queryAll('SELECT id FROM app_users WHERE email = ?', [email]);
  assert.equal(rows.length, 1, 'the account is a row in app_users');
  if (role === 'admin') {
    /* The case is about the transaction, not the account, so it registers its own non-root account
       rather than leaning on the job's administrator, which the single-root constraint reserves:
       051 allows exactly one head, so a second administrator names the one already there. */
    const head = await one("SELECT id FROM app_users WHERE role = 'admin' AND admin_head_id IS NULL AND id <> ? ORDER BY id LIMIT 1", [rows[0].id]);
    await queryAll("UPDATE app_users SET role = 'admin', admin_head_id = ? WHERE id = ?", [head ? head.id : null, rows[0].id]);
  }
  const user = { token: res.body.token, id: rows[0].id, email };
  created.users.push(user);
  return user;
}

/** A platform thread raised by a member of staff: its other side is the desk, so a message on it
 *  tells every other admin. That is the shape with more than one bell to write. */
async function staffThread(adminId) {
  const id = `bell-${crypto.randomBytes(6).toString('hex')}`;
  await queryAll(
    `INSERT INTO message_threads (id, subject, category, routed_to, status, created_by, participant_a, participant_b, pair_key, message_count, last_message_at)
     VALUES (?, 'A question for the desk', 'support', 'admin', 'open', ?, ?, NULL, NULL, 0, NOW())`,
    [id, adminId, adminId]
  );
  created.threads.push(id);
  return id;
}

test.before(async () => {
  const app = createApp();
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

test.after(async () => {
  for (const id of created.threads) {
    await queryAll('DELETE FROM messages WHERE thread_id = ?', [id]);
    await queryAll('DELETE FROM message_threads WHERE id = ?', [id]);
  }
  for (const u of created.users) {
    await queryAll('DELETE FROM notifications WHERE user_id = ?', [u.id]);
    await queryAll('DELETE FROM app_users WHERE id = ?', [u.id]);
  }
  if (server) await new Promise((r) => server.close(r));
});

test('a bell that fails takes the message and the bells already written with it', async () => {
  const asker = await register('admin');
  /* The sender is the thread's own participant, because a role is not a permission: the route lets
     an administrator read a conversation only when they are in it or the conversation is a report
     (backend/routes/messages.api.routes.js:449, access.mayReadThread). The case is a message that
     writes a bell to every other administrator and fails on the second, so the sender has to be the
     one person this thread already belongs to. */
  const sender = asker;
  const other = await register('admin');
  const threadId = await staffThread(asker.id);

  const before = await one('SELECT message_count FROM message_threads WHERE id = ?', [threadId]);
  assert.equal(Number(before.message_count), 0, 'the thread starts with no message');

  /* Force the failure on the second bell of this request and nowhere else. */
  const realGet = pool.getConnection.bind(pool);
  let bells = 0;
  pool.getConnection = async () => {
    const conn = await realGet();
    const realExecute = conn.execute.bind(conn);
    conn.execute = async (sql, params) => {
      if (/INSERT INTO notifications/i.test(String(sql))) {
        bells += 1;
        if (bells === 2) {
          const forced = new Error('forced: the second bell could not be written');
          forced.errno = 9999;
          throw forced;
        }
      }
      return realExecute(sql, params);
    };
    return conn;
  };

  let res;
  try {
    res = await api('/messages', {
      method: 'POST',
      headers: authHeaders(sender),
      body: JSON.stringify({ threadId, text: 'A message whose bell fails.' }),
    });
  } finally {
    pool.getConnection = realGet;
  }

  assert.equal(res.status, 500, 'the request fails rather than answering with a saved message');
  assert.equal(bells, 2, 'the second bell is the one that failed, so a first bell had been written');

  const messages = await queryAll('SELECT id FROM messages WHERE thread_id = ?', [threadId]);
  assert.equal(messages.length, 0, 'the message went with the bell that could not be written');

  const after = await one('SELECT message_count FROM message_threads WHERE id = ?', [threadId]);
  assert.equal(Number(after.message_count), 0, 'and the thread still counts no message');

  const bells_ = await queryAll(
    'SELECT id, user_id FROM notifications WHERE link LIKE ?',
    ['%thread=' + encodeURIComponent(String(threadId)) + '%']
  );
  assert.equal(bells_.length, 0, 'the bell that was written before the failure is gone too: ' + JSON.stringify(bells_));
});
