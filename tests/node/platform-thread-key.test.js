'use strict';
/*
 * One conversation per person with the platform, and it carries the person's key.
 *
 * A support thread has no second account: participant_b is NULL, so 033's unique index over
 * pair_key constrains none of them and MySQL allows any number of NULLs there. A student who
 * pressed Send, thought of one more thing and pressed Send again got two conversations with
 * Platform Admin, both titled with the default subject, one second apart.
 *
 * The rule has three parts and this file holds all three, as the rule rather than one fixture:
 *
 *   1. a support thread is keyed 'platform:<person>' - the person, not the category, because the
 *      student's support form sends 'student_admin' and keying on a category name would miss the
 *      one surface a person presses Send on twice;
 *   2. a second send from the same person reuses that thread instead of making a second one, and a
 *      different person gets their own;
 *   3. both writers apply it - the SQL route and the lite route - and the migration closes the rows
 *      that existed before either did.
 *
 *   node --test tests/platform-thread-key.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const bcrypt = require('bcryptjs');

const ROOT = path.join(__dirname, '..', '..');
const STATE_FILE = path.join(os.tmpdir(), `hyt-platform-key-${process.pid}-${Date.now()}.json`);
process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = STATE_FILE;

const PASSWORD = 'PlatformKeyLocal2026!';
const PEOPLE = [['hana@example.com', 'Hana Adel'], ['omar@example.com', 'Omar Fathy']];

function seedPeople() {
  const { loadState, saveState } = require('../../backend/lite/state');
  const state = loadState();
  const hash = bcrypt.hashSync(PASSWORD, 10);
  const nextId = () => { state.seq = Number(state.seq || 1) + 1; return state.seq; };
  for (const [email, name] of PEOPLE) {
    if (state.users.some((u) => u.email === email)) continue;
    state.users.push({
      id: nextId(), uuid: `uuid-${email}`, email, full_name: name, password_hash: hash,
      role: 'student', status: 'active', admin_head_id: null, scopes: [], created_at: '2026-12-01T00:00:00.000Z',
    });
  }
  saveState();
}

async function withServer(run) {
  /* each test starts with no conversation in the store, so one test's thread cannot be read as
     another's - the lite state is held in memory once loaded, so clearing it is what resets it */
  const { loadState, saveState } = require('../../backend/lite/state');
  const fresh = loadState();
  fresh.threads = [];
  fresh.messages = [];
  saveState();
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
    await run({ call, login });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try { fs.unlinkSync(STATE_FILE); } catch (e) { /* nothing to clean */ }
  }
}

function stateNow() {
  return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
}

function personId(email) {
  const user = stateNow().users.find((u) => u.email === email);
  assert.ok(user, `the seeded account ${email} exists`);
  return String(user.id);
}

test('a support thread is keyed to the person who opened it', async () => {
  await withServer(async ({ call, login }) => {
    const hana = await login('hana@example.com');
    /* the category the student's support form actually sends, with no participant: the other side
       is the platform */
    const opened = await call('POST', '/threads', hana, { message: 'my first question', category: 'student_admin' });
    assert.strictEqual(opened.status, 201, `the support thread is created, got ${opened.status}`);

    const threads = stateNow().threads.filter((t) => String(t.id) === String(opened.json.thread.id));
    assert.strictEqual(threads.length, 1, 'the thread is in the store');
    assert.strictEqual(threads[0].pairKey, 'platform:' + personId('hana@example.com'),
      'the key names the person, not the category and not the subject');
    assert.strictEqual(threads[0].participantId, null, 'and there is no second account to pair with');
  });
});

test('a second send from the same person joins that thread, and another person gets their own', async () => {
  await withServer(async ({ call, login }) => {
    const hana = await login('hana@example.com');
    const omar = await login('omar@example.com');
    const first = await call('POST', '/threads', hana, { message: 'one thing', category: 'student_admin' });
    const second = await call('POST', '/threads', hana, { message: 'and one more thing', category: 'student_admin' });
    assert.strictEqual(second.status, 200, `the second send answers 200, got ${second.status}`);
    assert.strictEqual(second.json.reused, true, 'and says it joined the conversation that exists');
    assert.strictEqual(String(second.json.thread.id), String(first.json.thread.id), 'the same conversation, not a second one');

    const hanaThreads = stateNow().threads.filter((t) => t.pairKey === 'platform:' + personId('hana@example.com'));
    assert.strictEqual(hanaThreads.length, 1, `one platform thread for one person, got ${hanaThreads.length}`);

    const read = await call('GET', '/threads/' + String(first.json.thread.id) + '/messages', hana);
    assert.deepStrictEqual((read.json.messages || []).map((m) => m.body), ['one thing', 'and one more thing'],
      'both messages are in the one conversation, in the order they were sent');

    const other = await call('POST', '/threads', omar, { message: 'my own question', category: 'student_admin' });
    assert.strictEqual(other.status, 201, 'a second person starts their own conversation');
    assert.notStrictEqual(String(other.json.thread.id), String(first.json.thread.id), 'not the first person\'s');
    assert.strictEqual(stateNow().threads.filter((t) => t.pairKey === 'platform:' + personId('omar@example.com')).length, 1,
      'keyed to the second person');

    const peek = await call('GET', '/threads/' + String(first.json.thread.id) + '/messages', omar);
    assert.strictEqual(peek.status, 403, 'and the first person\'s question is not readable by the second');
  });
});

test('both writers apply the rule, and the migration closes the rows that came before it', () => {
  const sql = fs.readFileSync(path.join(ROOT, 'backend/routes/messages.api.routes.js'), 'utf8');
  const post = sql.slice(sql.indexOf("router.post('/threads'"), sql.indexOf("router.get('/threads'"));
  assert.match(post, /platform:\$\{req\.user\.id\}/, 'the SQL route keys a support thread to the person');
  assert.match(post, /WHERE pair_key = \?/, 'and looks for the conversation that exists before inserting');
  assert.ok(post.indexOf('WHERE pair_key = ?') < post.indexOf('INSERT INTO message_threads'),
    'the lookup comes before the insert, or a second send would still make a second thread');

  const lite = fs.readFileSync(path.join(ROOT, 'backend/lite/routes.js'), 'utf8');
  assert.match(lite, /return userId === undefined \|\| userId === null \? null : 'platform:' \+ userId;/,
    'the lite route keys it the same way, so the two writers cannot disagree');
  assert.match(lite, /state\.threads\.find\(\(t\) => t\.pairKey === pairKey\)/,
    'and reuses the thread that key already names');

  const migration = fs.readFileSync(path.join(ROOT, 'database/sql/core/034_platform_thread_key.sql'), 'utf8');
  assert.match(migration, /SET pair_key = CONCAT\('platform:', participant_a\)/, 'the migration keys the rows that existed');
  assert.match(migration, /WHERE participant_b IS NULL/, 'only the rows with no second account');
  assert.match(migration, /AND pair_key IS NULL/, 'and only the ones with no key of their own, so a written key is never overwritten');
  assert.ok(!/^\s*(DELETE|DROP|TRUNCATE)\b/im.test(migration), 'it moves no row and loses no message');
  assert.match(migration, /must run after 033/i, 'and it says it has to run after 033, whose index it relies on');
  assert.match(migration, /merge/i, 'with the duplicate merge that has to happen before it');
});
