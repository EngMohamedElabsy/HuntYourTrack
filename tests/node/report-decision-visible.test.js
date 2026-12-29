'use strict';
/*
 * A resolved report must stop reading OPEN, and the student must be told.
 *
 * Measured on the real stack: PATCH /reports/1 {status:"actioned"} answered 200 and the row read
 * status=actioned with a resolved_at, while the student's support card still showed an OPEN pill
 * and a red unread 1. Two separate faults:
 *
 *   1. the thread list answered with message_threads.status - 'open' from the moment the thread is
 *      created and never changed - instead of the report's status;
 *   2. the SQL resolve route wrote no notification at all, so nothing could correct the card.
 *
 * The lite layer has done both correctly since the report flow existed, which is why the fault only
 * appeared on the real stack. This file proves the behaviour on lite (where it can be executed) and
 * holds the SQL shapes statically (where it cannot, without MySQL), which is the same split the
 * thread-pair test uses.
 *
 *   node --test tests/report-decision-visible.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const bcrypt = require('bcryptjs');

const root = path.join(__dirname, '..', '..');
const STATE_FILE = path.join(os.tmpdir(), `hyt-report-decision-${process.pid}-${Date.now()}.json`);
process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = STATE_FILE;
process.env.SEED_DEMO_ADMIN = 'true';
process.env.LITE_ADMIN_PASSWORD = 'AdminLocal2026!';
/* The lite demo administrator's own address is youssef.kamal@example.com, and the seat answers to
   LITE_ADMIN_EMAIL when a run names one. This test signs in as the administrator to reply and to
   resolve, so it names the address it uses instead of relying on whichever address the seat happens
   to carry: the seat's address changed once already and took this test red with it, which was the
   test reading a value it did not own. */
process.env.LITE_ADMIN_EMAIL = 'admin@huntyourtrack.local';

const PASSWORD = 'ReportDecision2026!';

function seed() {
  const { loadState, saveState } = require('../../backend/lite/state');
  const state = loadState();
  const hash = bcrypt.hashSync(PASSWORD, 10);
  if (!state.users.some((u) => u.email === 'reporter@example.com')) {
    state.seq = Number(state.seq || 1) + 1;
    state.users.push({ id: state.seq, uuid: 'uuid-reporter', email: 'reporter@example.com', full_name: 'Salma Ibrahim', password_hash: hash, role: 'student', status: 'active', admin_head_id: null, scopes: [], created_at: '2026-12-01T00:00:00.000Z' });
  }
  saveState();
}

test('a resolved report reads resolved on the thread and lands in the student bell', async () => {
  seed();
  const { createApp } = require('../../backend/app');
  const server = createApp({ mode: 'lite' }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  const call = async (method, route, token, body) => {
    const res = await fetch(base + route, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { json = null; }
    return { status: res.status, json };
  };
  const signIn = async (email, password) => (await call('POST', '/auth/login', null, { email, password })).json.token;

  try {
    const student = await signIn('reporter@example.com', PASSWORD);
    const admin = await signIn('admin@huntyourtrack.local', 'AdminLocal2026!');

    /* the student files a report against a catalogue course */
    const filed = await call('POST', '/reports', student, { entityType: 'course', entityId: 'course-6476', reason: 'Broken link' });
    assert.strictEqual(filed.status, 201, 'the report is filed');
    const reportId = filed.json.report.id;

    /* the admin replies, which opens the report's thread, then resolves the report */
    const replied = await call('POST', '/reports/' + reportId + '/reply', admin, { message: 'Looking into it.' });
    assert.ok([200, 201].includes(replied.status), 'the reply opens the thread');
    const resolved = await call('PATCH', '/reports/' + reportId, admin, { status: 'actioned' });
    assert.strictEqual(resolved.status, 200, 'the admin resolves the report');

    /* 1. the thread list answers with the REPORT's status */
    const threads = await call('GET', '/threads', student);
    const row = (threads.json.threads || []).find((t) => String(t.report_id || t.reportId || '') === String(reportId));
    assert.ok(row, 'the report thread is in the student list');
    assert.strictEqual(String(row.status), 'actioned', 'and its status is the report\'s, not the thread\'s "open"');

    /* 2. the student is told */
    const notes = await call('GET', '/notifications', student);
    const list = (notes.json && notes.json.notifications) || [];
    const decision = list.find((n) => n.kind === 'report_decision');
    assert.ok(decision, 'a decision notification is in the student\'s bell: ' + JSON.stringify(list.map((n) => n.kind)));
    assert.match(String(decision.title), /resolved/i, 'and it says the report was resolved');
    assert.strictEqual(decision.link, 'student.html#support', 'pointing at the support view');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try { fs.unlinkSync(STATE_FILE); } catch (e) { /* nothing to clean */ }
  }
});

test('the SQL layer has both halves, which cannot be executed here', () => {
  const messages = fs.readFileSync(path.join(root, 'backend/routes/messages.api.routes.js'), 'utf8');
  const threadsRoute = messages.slice(messages.indexOf("router.get('/threads'"), messages.indexOf("router.get('/threads/:id'"));
  assert.match(threadsRoute, /LEFT JOIN reports r ON r\.id = t\.report_id/, 'the thread list joins the report');
  assert.match(threadsRoute, /r\.status AS report_status/, 'and selects its status');
  assert.match(threadsRoute, /status: r\.report_status/, 'and answers with it for a report thread');

  const trust = fs.readFileSync(path.join(root, 'backend/routes/trust.api.routes.js'), 'utf8');
  const patch = trust.slice(trust.indexOf("router.patch('/reports/:id'"));
  assert.match(patch, /INSERT INTO notifications/, 'the resolve route writes a notification');
  assert.match(patch, /'report_decision'/, 'of the same kind the lite layer writes');
  assert.match(patch, /report\.reporter_id/, 'to the account that filed it');
});

test('every status the column can hold has a word, and none of them is a literal OPEN', () => {
  const messages = fs.readFileSync(path.join(root, 'frontend/js/messages.js'), 'utf8');
  /* the pill is rendered from the row's status, and the four values the column can hold all have a
     word: open, triaged, actioned/resolved, dismissed */
  assert.match(messages, /function reportStatusMark/, 'the mark is built from the row');
  assert.match(messages, /s === 'actioned' \|\| s === 'resolved'/, 'actioned has its own word');
  assert.match(messages, /s === 'dismissed'/, 'so does dismissed');
  assert.match(messages, /s === 'triaged' \? 'TRIAGED'/, 'and triaged, which used to read as OPEN');
  assert.match(messages, /'STATUS UNKNOWN'/, 'and an unknown value says so rather than claiming the report is open');
  assert.doesNotMatch(messages, /: 'OPEN';/, 'there is no fallback to OPEN for an unrecognised status');
});
