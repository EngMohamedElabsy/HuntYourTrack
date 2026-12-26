'use strict';
/*
 * A message can answer one message, and a person can put one reaction on it.
 *
 * Both are stored rows, not browser state: the reply points at the message it quotes, and a
 * reaction is a row per person per message. So the same reaction is one row that the other side
 * of the conversation reads, and the person who wrote it sees it as theirs while the person who
 * did not sees it as somebody else's.
 *
 * What this file holds, in the order the panel uses it:
 *   1. a reply carries the message it answers, with the quoted words, and survives a re-read;
 *   2. a reply to a message in ANOTHER conversation is refused rather than stored;
 *   3. two people react to the same message and both chips exist, each naming its author;
 *   4. changing your emoji replaces your reaction instead of stacking a second one;
 *   5. clearing removes only your own, and leaves the other person's alone;
 *   6. the full-stack migration carries the same two halves (a pointer and a unique key), held
 *      statically here because this run has no MySQL.
 *
 *   node --test tests/messages-reply-reaction.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const bcrypt = require('bcryptjs');

const STATE_FILE = path.join(os.tmpdir(), `hyt-msg-reaction-${process.pid}-${Date.now()}.json`);
process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = STATE_FILE;
process.env.SEED_DEMO_ADMIN = 'true';
process.env.LITE_ADMIN_PASSWORD = 'AdminLocal2026!';

const PASSWORD = 'MsgReactLocal2026!';

function seedPeople() {
  const { loadState, saveState } = require('../../backend/lite/state');
  const state = loadState();
  const hash = bcrypt.hashSync(PASSWORD, 10);
  const nextId = () => { state.seq = Number(state.seq || 1) + 1; return state.seq; };
  const people = [
    ['salma@example.com', 'Salma Ibrahim', 'student'],
    ['yara@example.com', 'Yara Mostafa', 'student'],
    ['nour@example.com', 'Nour Hassan', 'student'],
    ['moderator@example.com', 'Mona Adel', 'admin'],
  ];
  for (const [email, name, role] of people) {
    if (state.users.some((u) => u.email === email)) continue;
    state.users.push({
      id: nextId(), uuid: `uuid-${email}`, email, full_name: name, password_hash: hash,
      role, status: 'active', admin_head_id: null, scopes: [], created_at: '2026-12-01T00:00:00.000Z',
    });
  }
  saveState();
}

/* The lite store is one in-memory document per process, so a second test would otherwise read the
   first test's conversations. Clearing it in place keeps the same object every module already
   holds a reference to. */
function resetState() {
  const { loadState, emptyState, saveState } = require('../../backend/lite/state');
  const state = loadState();
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, emptyState());
  saveState();
}

async function withServer(fn) {
  resetState();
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
    await fn({ call, login });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try { fs.unlinkSync(STATE_FILE); } catch (e) { /* nothing to clean */ }
  }
}

test('a reply quotes the message it answers, and the quote survives a re-read', async () => {
  await withServer(async ({ call, login }) => {
    const salma = await login('salma@example.com');
    const admin = await login('moderator@example.com');

    const opened = await call('POST', '/threads', salma, { subject: 'Billing', message: 'the invoice shows two charges', category: 'student_admin' });
    assert.strictEqual(opened.status, 201, 'the student opens the conversation');
    const threadId = String(opened.json.thread.id);

    const detail = await call('GET', '/threads/' + threadId, salma);
    const first = (detail.json.messages || [])[0];
    assert.ok(first && first.id, 'the first message has an id to point at');
    assert.strictEqual(first.reply_to_id, null, 'an ordinary message quotes nothing');

    const answer = await call('POST', '/messages', admin, {
      threadId, text: 'Which two charges do you see?', replyToId: String(first.id),
    });
    assert.strictEqual(answer.status, 201, 'the admin answers one specific message');
    assert.strictEqual(String(answer.json.message.reply_to_id), String(first.id), 'the answer carries the pointer');

    /* read back by the person who was quoted: the quote is there, with the words and the author */
    const read = await call('GET', '/threads/' + threadId, salma);
    const reply = (read.json.messages || []).find((m) => m.body === 'Which two charges do you see?');
    assert.ok(reply, 'the answer is in the conversation');
    assert.strictEqual(String(reply.reply_to_id), String(first.id), 'it still points at the message it answers');
    assert.ok(reply.reply_to, 'the quote is carried with it');
    assert.strictEqual(reply.reply_to.body, 'the invoice shows two charges', 'the quoted words are the message it answers');
    assert.strictEqual(reply.reply_to.sender_name, 'Salma Ibrahim', 'and they are attributed to their author');

    /* the same read from the other side says the same thing, so both panels draw one quote */
    const adminRead = await call('GET', '/threads/' + threadId, admin);
    const adminReply = (adminRead.json.messages || []).find((m) => m.body === 'Which two charges do you see?');
    assert.strictEqual(String(adminReply.reply_to_id), String(first.id), 'the admin reads its own reply with the same quote');
  });
});

test('a reply to a message in another conversation is refused', async () => {
  await withServer(async ({ call, login }) => {
    const salma = await login('salma@example.com');
    const nour = await login('nour@example.com');

    const one = await call('POST', '/threads', salma, { message: 'salma speaking', category: 'student_admin' });
    const two = await call('POST', '/threads', nour, { message: 'nour speaking', category: 'student_admin' });
    const otherThreadMessage = (await call('GET', '/threads/' + String(two.json.thread.id), nour)).json.messages[0];

    const crossed = await call('POST', '/messages', salma, {
      threadId: String(one.json.thread.id), text: 'a reply across conversations', replyToId: String(otherThreadMessage.id),
    });
    assert.strictEqual(crossed.status, 400, 'a quote that points outside the conversation is refused');

    const read = await call('GET', '/threads/' + String(one.json.thread.id), salma);
    assert.strictEqual((read.json.messages || []).length, 1, 'and nothing was stored by the refused request');
  });
});

test('two people react to one message, each reaction naming its author, and one person has one', async () => {
  await withServer(async ({ call, login }) => {
    const salma = await login('salma@example.com');
    const admin = await login('moderator@example.com');

    const opened = await call('POST', '/threads', salma, { subject: 'Thanks', message: 'that fixed it, thank you', category: 'student_admin' });
    const threadId = String(opened.json.thread.id);
    const messageId = String((await call('GET', '/threads/' + threadId, salma)).json.messages[0].id);

    const adminReact = await call('POST', '/messages/' + messageId + '/reactions', admin, { emoji: '❤️' });
    assert.strictEqual(adminReact.status, 200, 'the admin reacts');

    /* the student sees the admin's reaction as somebody else's */
    const asStudent = await call('GET', '/threads/' + threadId, salma);
    const seenByStudent = asStudent.json.messages[0].reactions;
    assert.strictEqual(seenByStudent.length, 1, 'one reaction on the message');
    assert.strictEqual(seenByStudent[0].emoji, '❤️', 'with the emoji that was chosen');
    assert.strictEqual(seenByStudent[0].reactor_name, 'Mona Adel', 'and the name of the person who chose it');
    assert.strictEqual(seenByStudent[0].mine, false, 'not the reader\'s own');

    /* the student adds their own: two people, one message, two rows */
    await call('POST', '/messages/' + messageId + '/reactions', salma, { emoji: '👍' });
    const both = (await call('GET', '/threads/' + threadId, admin)).json.messages[0].reactions;
    assert.strictEqual(both.length, 2, 'two people reacting is two reactions');
    const byName = Object.fromEntries(both.map((r) => [r.reactor_name, r]));
    assert.ok(byName['Salma Ibrahim'] && byName['Mona Adel'], 'both are named: ' + JSON.stringify(both));
    assert.strictEqual(byName['Salma Ibrahim'].mine, false, 'the admin is reading somebody else\'s reaction');
    assert.strictEqual(byName['Mona Adel'].mine, true, 'and their own is marked as theirs');

    /* changing the emoji replaces the row: still one reaction for that person */
    const changed = await call('POST', '/messages/' + messageId + '/reactions', admin, { emoji: '🎉' });
    assert.strictEqual(changed.status, 200, 'a second reaction from the same person is accepted');
    const afterChange = (await call('GET', '/threads/' + threadId, admin)).json.messages[0].reactions;
    assert.strictEqual(afterChange.length, 2, `changing an emoji must not stack a third chip, got ${JSON.stringify(afterChange)}`);
    assert.strictEqual(afterChange.find((r) => r.reactor_name === 'Mona Adel').emoji, '🎉', 'the newer emoji is the one shown');
    assert.strictEqual(afterChange.filter((r) => r.reactor_name === 'Mona Adel').length, 1, 'one row for one person');

    /* clearing removes only your own */
    await call('POST', '/messages/' + messageId + '/reactions', admin, { emoji: '' });
    const afterClear = (await call('GET', '/threads/' + threadId, admin)).json.messages[0].reactions;
    assert.strictEqual(afterClear.length, 1, 'clearing one reaction leaves the other person\'s alone');
    assert.strictEqual(afterClear[0].reactor_name, 'Salma Ibrahim', 'and it is the other person\'s');
    assert.strictEqual(afterClear[0].emoji, '👍', 'with its emoji intact');
  });
});

test('a reaction is stored as a row, and the full-stack schema carries the same two rules', () => {
  const root = path.join(__dirname, '..', '..');
  const migration = fs.readFileSync(path.join(root, 'database/sql/core/037_message_reply_and_reaction.sql'), 'utf8');
  assert.match(migration, /ADD COLUMN reply_to_id BIGINT UNSIGNED NULL/, 'a message can point at the message it answers');
  assert.match(migration, /ON DELETE SET NULL/, 'and the answer survives the quoted message going away');
  assert.match(migration, /CREATE TABLE IF NOT EXISTS message_reactions/, 'reactions are their own rows');
  assert.match(migration, /UNIQUE KEY uq_reaction_one_per_person \(message_id, reactor_id\)/,
    'one person has one reaction on a message, and two people can share the message');

  const src = fs.readFileSync(path.join(root, 'backend/routes/messages.api.routes.js'), 'utf8');
  assert.match(src, /INSERT INTO messages \(thread_id, sender_id, sender_role, body, reply_to_id\)/,
    'the reply pointer is written in the same insert as the message');
  assert.match(src, /ON DUPLICATE KEY UPDATE emoji = VALUES\(emoji\)/,
    'changing a reaction replaces it instead of adding a second row');
  assert.match(src, /WHERE id = \? AND thread_id = \?/, 'a reply may only quote a message from its own conversation');
});
