'use strict';
/*
 * No surface keeps a reassuring word for a state it does not know.
 *
 * Ten sites defaulted an unknown or missing status to the most benign word in their set: APPROVED
 * for a catalogue item nobody reviewed, "submitted" for an application with no status, "Awaiting
 * review" for an approval status the store does not recognise, ACTIVE for a provider or an account
 * with no state, OPEN for a report thread whose report row could not be found. One of those ten cost
 * the report loop: a resolved report read OPEN.
 *
 * The rule this file holds, site by site:
 *   - a column that cannot be null has no missing case, so the fallback is deleted rather than left
 *     as a dead lie (accounts.status, applications.status, message_threads.status);
 *   - where a value can genuinely be absent or unrecognised, the label says so in the surface's own
 *     words: UNREVIEWED, STATUS NOT RECORDED, STATUS UNKNOWN, "not recorded".
 *
 * Both ways, every case: a row that has the value keeps its word, a row without it does not borrow
 * a reassuring one.
 *
 *   node --test tests/status-labels-truthful.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const bcrypt = require('bcryptjs');

const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

/* ---------------------------------------------------------------- approvals vocabulary */

test('an approval status the store does not know is said, not read as the queue word', () => {
  const file = path.join(root, 'frontend/js/approvals.js');
  const store = new Map();
  global.window = {};
  global.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const source = fs.readFileSync(file, 'utf8');
  new Function('window', 'localStorage', source)(global.window, global.localStorage);
  const A = global.window.HYT_APPROVALS;
  assert.ok(A && typeof A.label === 'function', 'the module loaded');

  /* the values it knows keep their words */
  assert.strictEqual(A.label('approved_once'), 'Approved once');
  assert.strictEqual(A.label('pending'), 'Awaiting review');
  assert.strictEqual(A.label('revoked'), 'Approval revoked');
  /* and the ones it does not are not given the queue's word */
  assert.strictEqual(A.label('something_new'), 'Status not recorded');
  assert.strictEqual(A.label(undefined), 'Status not recorded');

  /* one unknown row, one place: in the queue, labelled, and not also among the decided */
  store.set(A.POSTINGS_KEY, JSON.stringify([
    { id: 'p-unknown', title: 'Unknown status post', approval: { status: 'something_new' } },
    { id: 'p-pending', title: 'Waiting post', approval: { status: 'pending' } },
    { id: 'p-approved', title: 'Approved post', approval: { status: 'approved_once' } },
  ]));
  const queued = A.pending().map((p) => p.id);
  const decided = A.decided().map((p) => p.id);
  assert.ok(queued.includes('p-unknown'), 'the unreadable row is in the queue');
  assert.ok(!decided.includes('p-unknown'), 'and it is not also filed as decided');
  assert.ok(queued.includes('p-pending'), 'a waiting row is in the queue');
  assert.ok(decided.includes('p-approved'), 'an approved row is among the decided');
  assert.strictEqual(A.stateOf({ approval: { status: 'something_new' } }).label, 'Status not recorded');

  /* the count agrees with the list: one queue row, and it is the unreadable one */
  const counts = A.counts();
  assert.strictEqual(counts.pending, queued.length, 'the queue count is the queue list: ' + JSON.stringify(counts));
  assert.strictEqual(counts.not_recorded, 1, 'and the unreadable row is counted as such');
  assert.strictEqual(counts.approved_once, 1, 'a decision is still counted under its own word');
});

test('the queue split puts an unreadable status where a person will see it', () => {
  const { isQueueStatus, STATUSES } = require('../../backend/lib/postings');
  /* the answers stay answers */
  assert.strictEqual(isQueueStatus('approved_permanent'), false);
  assert.strictEqual(isQueueStatus('approved_once'), false);
  assert.strictEqual(isQueueStatus('revoked'), false);
  /* the queue holds the waiting, and anything nobody can read */
  assert.strictEqual(isQueueStatus('pending'), true);
  assert.strictEqual(isQueueStatus('something_new'), true);
  assert.strictEqual(isQueueStatus(undefined), true);
  assert.deepStrictEqual(STATUSES, ['pending', 'approved_permanent', 'approved_once', 'revoked']);
});

/* ---------------------------------------------------------------- lite, executed */

const STATE_FILE = path.join(os.tmpdir(), `hyt-status-truth-${process.pid}-${Date.now()}.json`);
const PW = 'StatusTruth2026!';

function writeState() {
  const hash = bcrypt.hashSync(PW, 10);
  const now = '2026-12-10T09:00:00.000Z';
  const users = [
    { id: 1, uuid: 'u-student', email: 'student@example.com', full_name: 'Student One', password_hash: hash, role: 'student', status: 'active', admin_head_id: null, scopes: [], created_at: now },
    /* no status at all: the case every default used to answer with a word */
    { id: 2, uuid: 'u-nostatus', email: 'nostatus@example.com', full_name: 'No Status', password_hash: hash, role: 'student', admin_head_id: null, scopes: [], created_at: now },
    { id: 3, uuid: 'u-suspended', email: 'suspended@example.com', full_name: 'Suspended One', password_hash: hash, role: 'student', status: 'suspended', admin_head_id: null, scopes: [], created_at: now },
    { id: 4, uuid: 'u-admin', email: 'admin@example.com', full_name: 'Admin One', password_hash: hash, role: 'admin', status: 'active', admin_head_id: null, scopes: ['manage_users', 'answer_support', 'manage_catalogue', 'approve_posts', 'manage_reports'], created_at: now },
  ];
  const reports = [{ id: 1, userId: 1, targetType: 'course', targetId: 'course-1', reason: 'Dead link', status: 'actioned', createdAt: now }];
  /* one posting whose approval status nobody can read, beside one that was approved */
  const postings = [
    { posting_id: 'p-unknown', title: 'Unknown status posting', employer_name: 'Acme', kind: 'internship', status: 'pending', approval: { status: 'something_new', at: now } },
    { posting_id: 'p-approved', title: 'Approved posting', employer_name: 'Acme', kind: 'internship', status: 'approved_once', approval: { status: 'approved_once', at: now } },
  ];
  const threads = [
    { id: 't-report-ok', subject: 'Report: course-1', category: 'student_admin', userId: 1, reportId: 1, status: 'open', createdAt: now },
    { id: 't-report-missing', subject: 'Report: course-2', category: 'student_admin', userId: 1, reportId: 99, status: 'open', createdAt: now },
    { id: 't-plain', subject: 'A question', category: 'student_admin', userId: 1, status: 'open', createdAt: now },
    { id: 't-plain-nostatus', subject: 'Another question', category: 'student_admin', userId: 1, createdAt: now },
  ];
  fs.writeFileSync(STATE_FILE, JSON.stringify({ users, reports, postings, threads, messages: [], seq: 10 }, null, 2));
}

test('a thread answers with its report\'s status, and says unknown rather than open when it cannot', async () => {
  writeState();
  process.env.DATABASE_MODE = 'lite';
  process.env.LITE_STATE_FILE = STATE_FILE;
  process.env.SEED_DEMO_ADMIN = 'false';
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
  try {
    const student = (await call('POST', '/auth/login', null, { email: 'student@example.com', password: PW })).json.token;
    const admin = (await call('POST', '/auth/login', null, { email: 'admin@example.com', password: PW })).json.token;
    assert.ok(student && admin, 'both accounts sign in');

    const threads = (await call('GET', '/threads', student)).json.threads || [];
    const byId = new Map(threads.map((t) => [t.id, t]));
    /* the value that exists keeps its word */
    assert.strictEqual(String(byId.get('t-report-ok').status), 'actioned', 'a resolved report reads actioned on its thread');
    assert.strictEqual(String(byId.get('t-plain').status), 'open', 'a plain thread with its own status keeps it');
    /* and a value nobody can read is not answered with the reassuring one */
    assert.strictEqual(String(byId.get('t-report-missing').status), 'unknown', 'a report thread whose report row is gone reads unknown, not open');
    assert.strictEqual(String(byId.get('t-plain-nostatus').status), 'unknown', 'a thread with no status reads unknown, not open');

    /* the queue split, through the server the console reads */
    const approvals = await call('GET', '/approvals', admin);
    assert.strictEqual(approvals.status, 200, 'the approvals queue answers: ' + approvals.status);
    const queued = (approvals.json.pending || []).map((p) => p.id);
    const settled = (approvals.json.decided || []).map((p) => p.id);
    assert.ok(queued.includes('p-unknown'), 'a posting with an unreadable status waits in the queue: ' + JSON.stringify({ queued, settled }));
    assert.ok(!settled.includes('p-unknown'), 'and is not also filed among the decided');
    assert.ok(settled.includes('p-approved'), 'an approved posting is among the decided');
    assert.ok(!queued.includes('p-approved'), 'and not in the queue');

    const accounts = (await call('GET', '/admin/users', admin)).json.users || [];
    const byEmail = new Map(accounts.map((u) => [String(u.email || '').toLowerCase(), u]));
    /* the column's own value travels */
    assert.strictEqual(String(byEmail.get('suspended@example.com').status), 'suspended', 'a suspended account reads suspended');
    assert.strictEqual(String(byEmail.get('student@example.com').status), 'active', 'an active account reads active');
    /* A state file written before status existed is repaired to 'active' at boot, the same thing
       migration 025 does to accounts - that is a migration, not a label. What must not happen is
       the mapper inventing the word for a row that has none, so that is checked where it lives. */
    const { userOut } = require('../../backend/lib/shapes');
    assert.strictEqual(String(userOut({ uuid: 'x', email: 'a@b', full_name: 'A', role: 'student', status: 'suspended' }).status), 'suspended', 'the shape carries the column');
    assert.strictEqual(userOut({ uuid: 'x', email: 'a@b', full_name: 'A', role: 'student' }).status, null, 'and says null, not active, when there is no column value');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try { fs.unlinkSync(STATE_FILE); } catch (e) { /* nothing to clean */ }
  }
});

/* ---------------------------------------------------------------- the ten sites, held */

test('no surface keeps a reassuring word for a state it does not know', () => {
  const admin = read('frontend/pages/admin.html');
  const student = read('frontend/pages/student.html');
  const messages = read('frontend/js/messages.js');
  const adminApi = read('backend/routes/admin.api.routes.js');
  const lite = read('backend/lite/routes.js');

  /* 1. catalogue moderation: a human never approved an untouched item */
  assert.doesNotMatch(admin, /modMap\[item\.id\] \|\| 'approved'/, 'the moderation badge no longer defaults to APPROVED');
  assert.match(admin, /modMap\[item\.id\] \|\| 'unreviewed'/, 'an item with no record is unreviewed');
  assert.match(admin, /status === 'approved' \? 'APPROVED' : 'UNREVIEWED'/, 'and the badge says which');

  /* 2. an application with no status must not read as safely in */
  assert.doesNotMatch(student, /a\.status \|\| 'submitted'/, 'the application mapper no longer invents submitted');
  assert.match(student, /a\.status \|\| 'Status not recorded'/, 'the card says the status is not recorded');

  /* 3 and 4. the approval queue: one unknown row cannot be both queued and decided */
  assert.doesNotMatch(read('frontend/js/approvals.js'), /LABELS\[a\.status \|\| 'pending'\]/, 'the label no longer falls back to the queue word');
  assert.doesNotMatch(read('frontend/js/approvals.js'), /return LABELS\[status\] \|\| LABELS\.pending;/, 'nor does label()');

  /* 4b. the approval pill on a row: an unknown status is printed, not given the queue's word */
  assert.doesNotMatch(admin, /const \[cls, text\] = map\[status\] \|\| map\.pending;/, 'the pill no longer falls back to the queue word');
  /* and the queue row asks the row for its status instead of printing the queue's word for all */
  assert.doesNotMatch(admin, /\$\{approvalPill\('pending'\)\}/, 'the queue row no longer hard-codes the queue word');
  assert.match(admin, /\$\{approvalPill\(A\.stateOf\(p\)\.status \|\| 'pending'\)\}/, 'it prints the row status');

  /* 5. a provider with no state is not counted as active */
  assert.doesNotMatch(admin, /state\.status\[p\.slug\] \|\| 'active'/, 'the provider status no longer defaults to active');
  assert.match(admin, /state\.status\[p\.slug\] \|\| p\.status \|\| 'status not recorded'/, 'it reads the server column, then says so');

  /* 6. the account badge prints the value it was given */
  assert.doesNotMatch(admin, /status: u\.status \|\| 'active'/, 'the account map no longer invents active');
  assert.match(admin, /String\(u\.status \|\| 'STATUS NOT RECORDED'\)\.toUpperCase\(\)/, 'an unreadable account status is printed as itself');

  /* 7 and 8. the server does not write the benign default into the answer */
  assert.doesNotMatch(adminApi, /status: r\.status \|\| 'active'/, 'the admin API sends the column, not a default');
  assert.doesNotMatch(lite, /status: r\.status \|\| 'active'/, 'lite does too');

  /* 9. the mapper does not turn a missing thread status into open */
  assert.doesNotMatch(messages, /status: row\.status \|\| 'open'/, 'the thread mapper no longer invents open');

  /* 10. lite: the report -> thread -> open chain is gone, not just its last word */
  assert.doesNotMatch(lite, /\|\| t\.status \|\| 'open'/, 'the chain that answered open is gone');
  assert.match(lite, /\|\| 'unknown'\)\s*\n\s*: \(t\.status \|\| 'unknown'\)/, 'both branches say unknown');
});
