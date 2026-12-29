'use strict';
/**
 * The same rule on the lite data layer: a student-to-student conversation is not in the
 * administrator's list, and a participant still sees their own.
 *
 * Lite keeps its threads in the state file, so the rule lives in canSeeThread() rather than in SQL.
 * The two layers have to answer the same question the same way, or the demo shows one product and
 * the server runs another.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

process.env.DATABASE_MODE = 'lite';
const STATE_FILE = path.join(os.tmpdir(), `hyt-thread-lite-${process.pid}-${crypto.randomBytes(6).toString('hex')}.json`);
process.env.LITE_STATE_FILE = STATE_FILE;
fs.rmSync(STATE_FILE, { force: true });

const { createApp } = require('../../backend/app');
const liteState = require('../../backend/lite/state');

let server;
let base;
const RUN = crypto.randomBytes(4).toString('hex');
const address = (who) => `${who}-${RUN}@huntyourtrack.test`;

async function call(method, url, { token, body } = {}) {
  const response = await fetch(base + url, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
  return { status: response.status, body: parsed };
}

async function register(email, name) {
  const response = await call('POST', '/auth/register', { body: { email, password: 'TestPass123!', name } });
  assert.equal(response.status, 201, `register failed: ${JSON.stringify(response.body)}`);
  return { token: response.body.token, id: response.body.user.id };
}

function promoteToAdmin(email) {
  const state = liteState.loadState();
  const user = state.users.find((u) => String(u.email || '').toLowerCase() === email.toLowerCase());
  assert.ok(user, `no lite account for ${email}`);
  user.role = 'admin';
  liteState.saveState();
}

test.before(async () => {
  const app = createApp({ mode: 'lite' });
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

test.after(async () => {
  if (server.closeAllConnections) server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(STATE_FILE, { force: true });
});

test('the admin list leaves out a student-to-student conversation, and the people in it keep it', async () => {
  const adminEmail = address('thread-admin');
  const admin = await register(adminEmail, 'Thread Admin');
  promoteToAdmin(adminEmail);

  const salmaEmail = address('thread-salma');
  const salma = await register(salmaEmail, 'Salma Thread');
  const yara = await register(address('thread-yara'), 'Yara Thread');

  const peer = await call('POST', '/threads', {
    token: salma.token,
    body: { category: 'student_peer', participantId: yara.id, message: 'about the assignment' },
  });
  assert.ok([200, 201].includes(peer.status), JSON.stringify(peer.body));
  const support = await call('POST', '/threads', {
    token: salma.token,
    body: { category: 'support', message: 'I need help with my account' },
  });
  assert.ok([200, 201].includes(support.status), JSON.stringify(support.body));

  const adminList = await call('GET', '/threads', { token: admin.token });
  assert.equal(adminList.status, 200);
  const ids = adminList.body.threads.map((t) => t.id);
  assert.ok(ids.includes(support.body.thread.id), 'the admin keeps a support conversation');
  assert.ok(!ids.includes(peer.body.thread.id), 'a student-to-student conversation is not in the admin list');

  const salmaList = await call('GET', '/threads', { token: salma.token });
  assert.ok(salmaList.body.threads.some((t) => t.id === peer.body.thread.id), 'a participant still sees it');
});
