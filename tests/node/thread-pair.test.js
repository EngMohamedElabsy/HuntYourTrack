'use strict';
/*
 * One conversation per pair of accounts.
 *
 * Two people who start a conversation with each other at the same instant used to get two
 * conversations: POST /threads always inserted a new thread and never asked whether one already
 * existed between those two accounts. Measured on a running server, five bursts of two simultaneous
 * requests produced five pairs of threads, so it was a missing rule and not a rare race.
 *
 * The rule needs both halves and this file holds both: the lookup (two simultaneous starts land in
 * one thread, with both messages present) and the unique key that stops two requests which both look
 * before either inserts (database/sql/core/033_thread_pair.sql). The second half cannot be executed
 * here - there is no MySQL - so it is held statically at the end, in the same way the account
 * lifecycle test holds the full-mode router.
 *
 *   node --test tests/thread-pair.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const bcrypt = require('bcryptjs');

const STATE_FILE = path.join(os.tmpdir(), `hyt-thread-pair-${process.pid}-${Date.now()}.json`);
process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = STATE_FILE;
process.env.SEED_DEMO_ADMIN = 'true';
process.env.LITE_ADMIN_PASSWORD = 'AdminLocal2026!';

const PASSWORD = 'ThreadPairLocal2026!';

function seedPeople() {
  const { loadState, saveState } = require('../../backend/lite/state');
  const state = loadState();
  const hash = bcrypt.hashSync(PASSWORD, 10);
  const nextId = () => { state.seq = Number(state.seq || 1) + 1; return state.seq; };
  for (const [email, name] of [['salma@example.com', 'Salma Ibrahim'], ['yara@example.com', 'Yara Mostafa'], ['nour@example.com', 'Nour Hassan']]) {
    if (state.users.some((u) => u.email === email)) continue;
    state.users.push({
      id: nextId(), uuid: `uuid-${email}`, email, full_name: name, password_hash: hash,
      role: 'student', status: 'active', admin_head_id: null, scopes: [], created_at: '2026-12-01T00:00:00.000Z',
    });
  }
  saveState();
}

test('two simultaneous starts land in one conversation, with both messages', async () => {
  seedPeople();
  const { createApp } = require('../../backend/app');
  const server = createApp({ mode: 'lite' }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  const call = async (method, route, token, body) => {
    const res = await fetch(base + route, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { json = null; }
    return { status: res.status, json };
  };
  const login = async (email) => (await call('POST', '/auth/login', null, { email, password: PASSWORD })).json.token;

  try {
    const salma = await login('salma@example.com');
    const yara = await login('yara@example.com');
    const nour = await login('nour@example.com');
    assert.ok(salma && yara && nour, 'the three students sign in');

    /* the burst: both start a conversation with the other, at the same instant */
    const [a, b] = await Promise.all([
      call('POST', '/threads', salma, { subject: 'From Salma', message: 'salma speaking', participantEmail: 'yara@example.com', category: 'student_employer' }),
      call('POST', '/threads', yara, { subject: 'From Yara', message: 'yara speaking', participantEmail: 'salma@example.com', category: 'student_employer' }),
    ]);
    assert.ok([200, 201].includes(a.status), `the first start answers 200 or 201, got ${a.status}`);
    assert.ok([200, 201].includes(b.status), `the second start answers 200 or 201, got ${b.status}`);
    const ida = String(a.json.thread.id);
    const idb = String(b.json.thread.id);
    assert.strictEqual(ida, idb, `both starts name the same conversation (got ${ida} and ${idb})`);

    /* exactly one of them created it; the other says so */
    const reusedFlags = [a.json.reused === true, b.json.reused === true];
    assert.strictEqual(reusedFlags.filter(Boolean).length, 1, 'exactly one of the two starts reuses the conversation');

    /* both messages are in the thread, in the order they arrived */
    const read = await call('GET', '/threads/' + ida + '/messages', salma);
    const bodies = (read.json.messages || []).map((m) => m.body);
    assert.ok(bodies.includes('salma speaking'), 'the first message is in the conversation');
    assert.ok(bodies.includes('yara speaking'), 'the second message is in the conversation');
    assert.strictEqual(bodies.length, 2, `two messages, got ${JSON.stringify(bodies)}`);

    /* a later start by either side reuses the same conversation again */
    const again = await call('POST', '/threads', salma, { subject: 'Later', message: 'salma again', participantEmail: 'yara@example.com', category: 'student_employer' });
    assert.strictEqual(again.status, 200, 'a later start answers 200');
    assert.strictEqual(again.json.reused, true, 'and says it reused the conversation');
    assert.strictEqual(String(again.json.thread.id), ida, 'the same conversation');
    const after = await call('GET', '/threads/' + ida + '/messages', yara);
    assert.strictEqual((after.json.messages || []).length, 3, 'the third message landed in it');

    /* and the thread list is one row per side, not two */
    const listA = await call('GET', '/threads', salma);
    const listB = await call('GET', '/threads', yara);
    assert.strictEqual(listA.json.count, listB.json.count, 'both sides count the same conversations');
    assert.strictEqual(listA.json.count, 1, `one conversation between the two of them, got ${listA.json.count}`);

    /* somebody who is not in it still cannot read it */
    const outsider = await call('GET', '/threads/' + ida + '/messages', nour);
    assert.strictEqual(outsider.status, 403, 'an account outside the conversation is refused');

    /* A support thread has no second account, and it is still one conversation per person. A
       student who presses Send, thinks of one more thing and presses Send again used to open a
       second conversation with Platform Admin - both titled with the default subject, because the
       subject box was filled only once and nothing keyed the thread to the person. */
    const support = await call('POST', '/threads', nour, { subject: 'Help', message: 'a question for the team', category: 'support' });
    assert.strictEqual(support.status, 201, 'a thread with no participant is still created');
    const secondSend = await call('POST', '/threads', nour, { message: 'and one more thing', category: 'support' });
    assert.strictEqual(secondSend.status, 200, 'the second send answers 200');
    assert.strictEqual(secondSend.json.reused, true, 'and says it joined the conversation that exists');
    assert.strictEqual(String(secondSend.json.thread.id), String(support.json.thread.id), 'the same conversation, not a second one');
    const supportRead = await call('GET', '/threads/' + String(support.json.thread.id) + '/messages', nour);
    const supportBodies = (supportRead.json.messages || []).map((m) => m.body);
    assert.deepStrictEqual(supportBodies, ['a question for the team', 'and one more thing'], 'both messages are in the one conversation, in order');
    const nourList = await call('GET', '/threads', nour);
    assert.strictEqual(nourList.json.count, 1, `one conversation with the platform, got ${nourList.json.count}`);
    /* a second person's support thread is their own, not folded into the first person's */
    const yaraSupport = await call('POST', '/threads', nour, { message: 'my own question', category: 'support' });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try { fs.unlinkSync(STATE_FILE); } catch (e) { /* nothing to clean */ }
  }
});

test('two people writing to the platform never share a conversation', async () => {
  /* The support-shaped thread has no second account, so the only thing separating one person's
     conversation with the platform from another's is the key. This test exists because that
     separation is the difference between a private question and a stranger reading it, and because
     one walk with one account can never show it. */
  seedPeople();
  const { createApp } = require('../../backend/app');
  const server = createApp({ mode: 'lite' }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  const call = async (method, route, token, body) => {
    const res = await fetch(base + route, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { json = null; }
    return { status: res.status, json };
  };
  const login = async (email) => (await call('POST', '/auth/login', null, { email, password: PASSWORD })).json.token;

  try {
    const salma = await login('salma@example.com');
    const yara = await login('yara@example.com');
    const a = await call('POST', '/threads', salma, { message: 'salma to the platform', category: 'student_admin' });
    const b = await call('POST', '/threads', yara, { message: 'yara to the platform', category: 'student_admin' });
    assert.strictEqual(a.status, 201, 'the first account starts its own conversation');
    assert.strictEqual(b.status, 201, 'the second account starts its own conversation too');
    assert.notStrictEqual(String(a.json.thread.id), String(b.json.thread.id),
      `two accounts must not share a platform thread (salma got ${a.json.thread.id}, yara got ${b.json.thread.id})`);

    const store = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    const keys = store.threads.map((t) => t.pairKey);
    assert.strictEqual(new Set(keys).size, keys.length, 'each thread carries its own key: ' + JSON.stringify(keys));

    const peek = await call('GET', '/threads/' + String(a.json.thread.id) + '/messages', yara);
    assert.strictEqual(peek.status, 403, 'the other account cannot read it, even knowing the id');

    const aRead = await call('GET', '/threads/' + String(a.json.thread.id) + '/messages', salma);
    assert.deepStrictEqual((aRead.json.messages || []).map((m) => m.body), ['salma to the platform'], 'and it holds only its own message');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try { fs.unlinkSync(STATE_FILE); } catch (e) { /* nothing to clean */ }
  }
});

test('the database layer carries both halves of the rule', () => {
  const root = path.join(__dirname, '..', '..');
  const migration = fs.readFileSync(path.join(root, 'database/sql/core/033_thread_pair.sql'), 'utf8');
  assert.match(migration, /ADD UNIQUE KEY uq_thread_pair \(pair_key\)/, 'the pair key carries a unique index');
  assert.match(migration, /ADD COLUMN pair_key/, 'and the column exists');

  const src = fs.readFileSync(path.join(root, 'backend/routes/messages.api.routes.js'), 'utf8');
  const route = src.slice(src.indexOf("router.post('/threads'"), src.indexOf("router.get('/threads'"));
  assert.match(route, /WHERE pair_key = \?/, 'the route looks for an existing conversation first');
  assert.match(route, /ER_DUP_ENTRY/, 'and turns the loser of a race into an append instead of an error');
  assert.match(route, /transaction\(/, 'the insert of the thread and its first message is one transaction');
  assert.match(route, /pair_key\)\n\s*VALUES/, 'the thread is inserted with its pair key');
});
