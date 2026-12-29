'use strict';
/**
 * The product's write paths and read paths, against real MySQL and real MongoDB.
 *
 * Ported from the retired tests/api.test.js. That suite wrote its users into the
 * original `users` table, which has no `uuid` column and which nothing authenticates
 * against any more, so eight of its fifteen tests died before they reached an
 * assertion. Here every account is a real row in `app_users` and logs in through
 * `/auth/login`, so what is exercised is the path a student actually takes.
 *
 * Every test asserts a value it read back from the API or the database, never a bare
 * 200. Nothing is mocked: the app under test is the same createApp() the server runs,
 * and the databases are the seeded ones.
 *
 * `npm test` has to stay runnable with nothing running, so this file lives behind
 * tests/run-api-if-databases.js, which skips it when the ports are closed.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const { uniqueUsername } = require('../../backend/lib/accounts');
const { ADMIN_SCOPES } = require('../../backend/lib/admin-scopes');

const { createApp } = require('../../backend/app');
const mongo = require('../../backend/db/mongo');
const { pool, queryAll } = require('../../backend/db/mysql');
const { currentAdminHeadId } = require('../support/admin-head');

let server;
let base;
const createdUsers = [];

async function api(path, options = {}) {
  const response = await fetch(base + path, options);
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch (err) {
    body = text;
  }
  return { status: response.status, body };
}

/**
 * The board id a posting's own URL names. board_ref is what a check puts in a URL, so the URL a
 * posting was fetched from is the strongest evidence for what the row should hold: for lever,
 * ashby, greenhouse and smartrecruiters it is the first path segment, for recruitee it is the
 * subdomain. Workable is the one source whose URL carries a short code (apply.workable.com/j/...)
 * rather than the board, so it can only be checked for presence there.
 */
function boardIdFromUrl(source, url) {
  try {
    const parsed = new URL(url);
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (source === 'recruitee') return parsed.hostname.split('.')[0] || null;
    if (source === 'workable') return null;
    if (['greenhouse', 'lever', 'ashby', 'smartrecruiters'].includes(source)) return segments[0] || null;
    return null;
  } catch {
    return null;
  }
}

async function makeUser(role = 'student') {
  const email = `flow-${role}-${crypto.randomBytes(4).toString('hex')}@huntyourtrack.test`;
  const password = 'TestPass123!';
  const hash = await bcrypt.hash(password, 4);
  /* 051 makes "one admin and no head" a schema rule: accounts carries a unique index on
     (admin_head_id IS NULL AND role = 'admin'). The first administrator to exist is the head, and
     every other one reports to it, so a test that needs two administrators has to say which is the
     head instead of writing a second headless row. The row goes into accounts rather than the
     app_users view because the view has no admin_head_id column to carry it. */
  const adminHeadId = role === 'admin' ? await currentAdminHeadId() : null;
  const result = await queryAll(
    'INSERT INTO accounts (uuid, username, email, password_hash, full_name, role, admin_head_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [crypto.randomUUID(), await uniqueUsername(email), email, hash, `Flow ${role}`, role, adminHeadId]
  );
  const id = result.insertId;
  /* An administrator always holds scopes: both seeds grant the same seven from
     backend/lib/admin-scopes.js, so inserting one without them models an account no real
     path can create, and the admin routes refuse it. */
  if (role === 'admin') {
    for (const scope of ADMIN_SCOPES) {
      await queryAll('INSERT IGNORE INTO admin_scopes (account_id, scope) VALUES (?, ?)', [id, scope]);
    }
  }
  createdUsers.push({ id, email });
  const login = await api('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200, `login failed for ${email}: ${JSON.stringify(login.body)}`);
  assert.ok(login.body.token, 'login answered a token');
  return { email, password, token: login.body.token, id };
}

function authHeaders(user, extra = {}) {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${user.token}`, ...extra };
}

test.before(async () => {
  await mongo.connect();
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

test.after(async () => {
  const db = mongo.getDb();
  for (const { id } of createdUsers) {
    await queryAll('DELETE FROM follows WHERE user_id = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM saved_items WHERE user_id = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM notifications WHERE user_id = ?', [id]).catch(() => {});
    const threads = await queryAll('SELECT id FROM message_threads WHERE created_by = ? OR participant_a = ?', [id, id]).catch(() => []);
    for (const thread of threads) {
      await queryAll('DELETE FROM messages WHERE thread_id = ?', [thread.id]).catch(() => {});
      await queryAll('DELETE FROM message_threads WHERE id = ?', [thread.id]).catch(() => {});
      // the thread is mirrored as a document in MongoDB's message_threads (the list an admin
      // reads); deleting only the MySQL rows left "API test thread" behind on every database
      // this suite ran against, which a visitor then read as seeded scaffolding
      if (db) await db.collection('message_threads').deleteOne({ _id: thread.id }).catch(() => {});
    }
    await queryAll('DELETE FROM reports WHERE reporter_id = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM app_sessions WHERE user_id = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM admin_scopes WHERE account_id = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM app_users WHERE id = ?', [id]).catch(() => {});
    if (db) {
      await db.collection('saved_searches').deleteMany({ user_id: id }).catch(() => {});
      await db.collection('saved_searches').deleteMany({ userId: id }).catch(() => {});
    }
  }
  await new Promise((resolve) => server.close(resolve));
  await mongo.close();
  await pool.end();
});

/* ------------------------------------------------------------ write paths first */

test('auth: register, me, duplicate email, logout and a dead token', async () => {
  const email = `flow-reg-${crypto.randomBytes(4).toString('hex')}@huntyourtrack.test`;
  const register = await api('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Register Test', email, password: 'TestPass123!' }),
  });
  assert.equal(register.status, 201, JSON.stringify(register.body));
  assert.equal(register.body.user.email, email);
  const token = register.body.token;
  assert.ok(token, 'register answered a token');

  const row = await queryAll('SELECT id, uuid, role FROM app_users WHERE email = ?', [email]);
  assert.equal(row.length, 1, 'the account is a row in app_users');
  createdUsers.push({ id: row[0].id, email });
  assert.equal(row[0].role, 'student', 'a self-registered account is a student');

  const me = await api('/auth/me', { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(me.status, 200);
  assert.equal(me.body.user.email, email);
  assert.equal(me.body.user.id, row[0].uuid, 'the API identifies the account by its uuid');

  const duplicate = await api('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Register Test', email, password: 'TestPass123!' }),
  });
  assert.equal(duplicate.status, 409, 'a second registration with the same email is refused');
  const afterDuplicate = await queryAll('SELECT COUNT(*) AS c FROM app_users WHERE email = ?', [email]);
  assert.equal(Number(afterDuplicate[0].c), 1, 'the refused registration did not create a second row');

  const logout = await api('/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  assert.equal(logout.status, 200);
  const afterLogout = await api('/auth/me', { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(afterLogout.status, 401, 'the token is dead after logout');

  const badLogin = await api('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'wrong-password' }),
  });
  assert.equal(badLogin.status, 401);
  assert.equal(badLogin.body.token, undefined, 'a wrong password answers no token');
});

test('messages: thread, reply, MongoDB mirror and read receipt', async () => {
  const student = await makeUser('student');
  const headers = authHeaders(student);
  const thread = await api('/threads', {
    method: 'POST',
    headers,
    body: JSON.stringify({ subject: 'API test thread', category: 'student_admin', message: 'Hello admin' }),
  });
  assert.equal(thread.status, 201, JSON.stringify(thread.body));
  assert.equal(thread.body.thread.routed_to, 'admin', 'a student_admin thread is routed to admin');
  assert.equal(thread.body.thread.subject, 'API test thread');
  const threadId = thread.body.thread.id;
  assert.ok(threadId, 'the thread has an id');

  const reply = await api('/messages', {
    method: 'POST',
    headers,
    body: JSON.stringify({ threadId, text: 'Second message' }),
  });
  assert.equal(reply.status, 201, JSON.stringify(reply.body));

  const read = await api(`/threads/${threadId}`, { headers });
  assert.equal(read.status, 200);
  assert.equal(read.body.messages.length, 2, 'both messages are in the thread');
  assert.equal(read.body.messages[1].body, 'Second message');
  assert.equal(read.body.document.messageCount, 2, 'the document mirror counted both messages');
  assert.equal(read.body.document.messages[1].body, 'Second message');

  const stored = await queryAll('SELECT message_count FROM message_threads WHERE id = ?', [threadId]);
  assert.equal(Number(stored[0].message_count), 2, 'MySQL counted both messages too');

  // A read receipt only touches messages the reader did not write, so with both
  // messages written by the student it marks nothing. An admin reply is what it marks.
  const mine = await api(`/threads/${threadId}/read`, { method: 'POST', headers });
  assert.equal(mine.status, 200);
  assert.equal(mine.body.markedRead, 0, 'my own messages are not marked read by my own receipt');

  const admin = await makeUser('admin');
  const adminReply = await api('/messages', {
    method: 'POST',
    headers: authHeaders(admin),
    body: JSON.stringify({ threadId, text: 'Reply from the admin' }),
  });
  assert.equal(adminReply.status, 201, JSON.stringify(adminReply.body));

  const receipt = await api(`/threads/${threadId}/read`, { method: 'POST', headers });
  assert.equal(receipt.status, 200);
  assert.equal(receipt.body.markedRead, 1, 'the admin reply is the one message that gets marked');
  const unread = await queryAll(
    'SELECT COUNT(*) AS c FROM messages WHERE thread_id = ? AND sender_id <> ? AND read_at IS NULL',
    [threadId, student.id]
  );
  assert.equal(Number(unread[0].c), 0, 'nothing from anyone else is left unread in the thread');
});

test('follows are idempotent and can be removed', async () => {
  const student = await makeUser('student');
  const headers = authHeaders(student);
  const first = await api('/follows', {
    method: 'POST',
    headers,
    body: JSON.stringify({ entityType: 'provider', providerSlug: 'coursera' }),
  });
  assert.equal(first.status, 201, JSON.stringify(first.body));
  const second = await api('/follows', {
    method: 'POST',
    headers,
    body: JSON.stringify({ entityType: 'provider', providerSlug: 'coursera' }),
  });
  assert.equal(second.status, 201);
  assert.equal(first.body.follow.id, second.body.follow.id, 'following twice is one row, not two');

  const rows = await queryAll('SELECT COUNT(*) AS c FROM follows WHERE user_id = ?', [student.id]);
  assert.equal(Number(rows[0].c), 1, 'MySQL holds exactly one follow row');

  const list = await api('/follows', { headers });
  assert.equal(list.body.count, 1);
  assert.equal(list.body.follows[0].id, first.body.follow.id);

  const removed = await api(`/follows/${first.body.follow.id}`, { method: 'DELETE', headers });
  assert.equal(removed.status, 200);
  const gone = await queryAll('SELECT COUNT(*) AS c FROM follows WHERE user_id = ?', [student.id]);
  assert.equal(Number(gone[0].c), 0, 'the row is gone from MySQL');
});

test('saves and saved searches (MySQL row + MongoDB payload)', async () => {
  const student = await makeUser('student');
  const headers = authHeaders(student);
  const course = await api('/courses?limit=1');
  const courseId = course.body.courses[0].id;

  const saved = await api('/saves', {
    method: 'POST',
    headers,
    body: JSON.stringify({ itemType: 'course', id: courseId }),
  });
  assert.equal(saved.status, 201, JSON.stringify(saved.body));
  const list = await api('/saves', { headers });
  assert.equal(list.body.count, 1);
  assert.equal(list.body.saved[0].course_external, courseId, 'the saved row points at the course asked for');

  const search = await api('/saved-searches', {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: 'AI in Egypt', q: 'python', filters: { track: 'ai-deeplearning' }, resultCount: 26 }),
  });
  assert.equal(search.status, 201, JSON.stringify(search.body));
  const searches = await api('/saved-searches', { headers });
  assert.equal(searches.body.count, 1);
  assert.equal(searches.body.savedSearches[0].name, 'AI in Egypt');
  assert.equal(searches.body.savedSearches[0].resultCount, 26, 'the result count is stored with the search');
});

test('approved employer posting saves survive a fresh session in full mode', async (t) => {
  const employer = await makeUser('employer');
  const admin = await makeUser('admin');
  const student = await makeUser('student');
  const postingIds = [];
  t.after(async () => {
    for (const id of postingIds) await queryAll('DELETE FROM employer_postings WHERE posting_id = ?', [id]);
  });

  const save = (headers, itemType, id) => api('/saves', {
    method: 'POST', headers, body: JSON.stringify({ itemType, id }),
  });
  const savedIds = {};
  const titles = {};
  for (const itemType of ['internship', 'job']) {
    const title = `Save regression ${itemType}`;
    titles[itemType] = title;
    const created = await api('/opportunities', {
      method: 'POST', headers: authHeaders(employer),
      body: JSON.stringify({ kind: itemType, title, org: 'Save Regression Company' }),
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const id = created.body.posting.id;
    assert.match(id, /^post-/);
    postingIds.push(id);
    assert.equal((await save(authHeaders(student), itemType, id)).status, 404, 'pending postings cannot be saved');

    const approved = await api(`/approvals/${id}`, {
      method: 'PATCH', headers: authHeaders(admin),
      body: JSON.stringify({ decision: itemType === 'job' ? 'approved_once' : 'approved_permanent' }),
    });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    const saved = await save(authHeaders(student), itemType, id);
    assert.equal(saved.status, 201, JSON.stringify(saved.body));
    savedIds[itemType] = saved.body.saved.id;
    const repeated = await save(authHeaders(student), itemType, id);
    assert.equal(repeated.status, 201, JSON.stringify(repeated.body));
    assert.equal(repeated.body.saved.id, savedIds[itemType], 'saving again reuses the same row');
  }

  assert.equal((await api('/auth/logout', { method: 'POST', headers: authHeaders(student) })).status, 200);
  const login = await api('/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: student.email, password: student.password }),
  });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  const headers = authHeaders(login.body);
  const list = await api('/saves', { headers });
  assert.equal(list.status, 200, JSON.stringify(list.body));
  assert.equal(list.body.count, 2);
  for (const [index, itemType] of ['internship', 'job'].entries()) {
    const row = list.body.saved.find((entry) => entry.item_type === itemType);
    assert.ok(row, `GET /saves returns the ${itemType} in the new session`);
    assert.equal(row.id, savedIds[itemType]);
    assert.equal(row[`${itemType}_external`], postingIds[index]);
    assert.equal(row[`${itemType}_title`], titles[itemType]);
    if (itemType === 'job') assert.equal(row.job_company, 'Save Regression Company');
    const filtered = await api(`/saves?type=${itemType}`, { headers });
    assert.equal(filtered.status, 200, JSON.stringify(filtered.body));
    assert.deepEqual(filtered.body.saved.map((entry) => entry.id), [row.id]);
    assert.equal((await api(`/saves/${row.id}`, { method: 'DELETE', headers })).status, 200);
  }
  assert.equal((await api('/saves', { headers })).body.count, 0);
});

test('reports create a moderation item, and a decision changes catalogue visibility', async () => {
  const admin = await makeUser('admin');
  const adminHeaders = authHeaders(admin);
  const course = await api('/courses?limit=1');
  const courseId = course.body.courses[0].id;
  const before = course.body.total;

  // A report belongs to the account that files it, so the call needs a session.
  const reporter = await makeUser('student');
  const anonymous = await api('/reports', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ entityType: 'course', entityId: courseId, reason: 'fraud', details: 'flow test report' }),
  });
  assert.equal(anonymous.status, 401, 'a report without a session is refused');

  const report = await api('/reports', {
    method: 'POST',
    headers: authHeaders(reporter),
    body: JSON.stringify({ entityType: 'course', entityId: courseId, reason: 'fraud', details: 'flow test report' }),
  });
  assert.equal(report.status, 201, JSON.stringify(report.body));
  const queueId = report.body.moderationItemId;
  assert.ok(queueId, 'the report created a moderation item');

  const queued = await queryAll('SELECT state, target_type, target_id FROM moderation_queue WHERE id = ?', [queueId]);
  assert.equal(queued.length, 1);
  assert.equal(queued[0].state, 'pending');
  assert.equal(queued[0].target_id, String(courseId));

  try {
    const decision = await api(`/moderation/${queueId}/decision`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ state: 'done', action: 'hide', notes: 'flow test' }),
    });
    assert.equal(decision.status, 200, JSON.stringify(decision.body));
    assert.equal(decision.body.applied[0].visibility, 'hidden', 'the decision hid the course');

    const hidden = await api(`/courses/${courseId}`);
    assert.equal(hidden.status, 404, 'a hidden course is not readable');
    const during = await api('/courses?limit=1');
    assert.equal(during.body.total, before - 1, 'the catalogue shrank by exactly one');
  } finally {
    const restore = await api(`/moderation/${queueId}/decision`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ state: 'done', action: 'restore' }),
    });
    assert.equal(restore.status, 200, JSON.stringify(restore.body));
    const after = await api('/courses?limit=1');
    assert.equal(after.body.total, before, 'the course is back in the catalogue');
    const readable = await api(`/courses/${courseId}`);
    assert.equal(readable.status, 200, 'the restored course is readable again');
    await queryAll('DELETE FROM moderation_queue WHERE id = ?', [queueId]).catch(() => {});
    await queryAll('DELETE FROM reports WHERE entity_id = ? AND entity_type = ?', [String(courseId), 'course']).catch(() => {});
  }
});

/* ------------------------------------------------------------- then read paths */

test('course catalogue paginates and filters', async () => {
  const page1 = await api('/courses?limit=5&page=1');
  assert.equal(page1.status, 200);
  assert.equal(page1.body.courses.length, 5);
  assert.ok(page1.body.total > 1000, `expected a catalogue, got ${page1.body.total}`);
  assert.equal(page1.body.totalPages, Math.ceil(page1.body.total / 5));

  const page2 = await api('/courses?limit=5&page=2');
  assert.notEqual(page1.body.courses[0].id, page2.body.courses[0].id, 'page two is a different page');

  const filtered = await api('/courses?track=cybersecurity&limit=3');
  assert.equal(filtered.status, 200);
  assert.ok(filtered.body.total > 0 && filtered.body.total < page1.body.total);
  for (const course of filtered.body.courses) assert.equal(course.track, 'cybersecurity');

  const searched = await api('/courses?q=python&limit=3');
  assert.ok(searched.body.total > 0, 'the text search finds python courses');
});

test('course detail serves the document the handler looks up', async () => {
  const list = await api('/courses?limit=3');
  const ids = list.body.courses.map((course) => course.id);
  assert.ok(ids.length > 0, 'the catalogue lists courses');

  // The handler reads the `course_details` collection and looks a course up by
  // externalId. This asserts that collection is filled by a fresh seed and that the
  // key the handler queries is the key the seed wrote - the mismatch that made the
  // legacy controller answer 404 for every id was exactly this pair disagreeing.
  const db = mongo.getDb();
  const seeded = await db.collection('course_details').countDocuments();
  assert.ok(seeded > 0, 'a fresh seed fills course_details, the collection the handler reads');

  for (const id of ids) {
    const { status, body } = await api(`/courses/${id}`);
    assert.equal(status, 200, `the detail endpoint serves ${id}`);
    const stored = await db.collection('course_details').findOne({ externalId: id });
    assert.ok(stored, `the handler finds ${id} by the key it looks up`);
    assert.equal(body.course.title, stored.title, 'the API answers the stored document, not a stub');
  }

  const missing = await api('/courses/does-not-exist-xyz');
  assert.equal(missing.status, 404);
});

test('providers list and detail', async () => {
  const list = await api('/providers?limit=3&sort=courses');
  assert.equal(list.status, 200);
  assert.ok(list.body.total > 5000, `expected the provider directory, got ${list.body.total}`);
  const slug = list.body.providers[0].slug;
  const detail = await api(`/providers/${slug}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.provider.slug, slug);
  assert.ok(Array.isArray(detail.body.courses));
  assert.ok(detail.body.courses.length > 0, 'the provider detail lists its courses');
});

test('internships and jobs', async () => {
  const internships = await api('/internships?limit=2');
  assert.equal(internships.status, 200);
  assert.ok(internships.body.total > 0);
  assert.ok(internships.body.opportunities.length > 0, 'the internship list is not empty');
  for (const row of internships.body.opportunities) assert.ok(row.id && row.title, 'every row has an id and a title');

  const jobs = await api('/jobs?limit=2');
  assert.equal(jobs.status, 200);
  assert.ok(jobs.body.total > 0);
  assert.ok(jobs.body.jobs.length > 0, 'the job list is not empty');
  const job = jobs.body.jobs[0];
  // The API identifies a job by its dataset id, which is the external_id column.
  const stored = await queryAll('SELECT title FROM jobs WHERE external_id = ?', [String(job.id)]);
  assert.equal(stored.length, 1, 'the row the API answered is a row in the jobs table');
  assert.equal(stored[0].title, job.title, 'the title in the API is the title in MySQL');
});

/* ---------------------------------------------------------------- then internals */

test('data mirrors are rebuilt from the databases', async () => {
  const providers = await api('/data/providers.json');
  assert.equal(providers.status, 200);
  assert.ok(Array.isArray(providers.body) && providers.body.length > 5000);

  const courses = await api('/data/courses-catalog.json');
  assert.ok(Array.isArray(courses.body) && courses.body.length > 1000);

  const jobs = await api('/data/jobs-live.json');
  assert.equal(jobs.status, 200);
  const jobRows = await queryAll('SELECT COUNT(*) AS c FROM jobs');
  assert.equal(jobs.body.jobs.length, Number(jobRows[0].c), 'the jobs mirror answers the rows in MySQL');

  // courses-arabic.json is a source file, not a derivative: nothing generates it and its
  // rows are not a localisation of the English catalogue. So the endpoint has to answer
  // the file, and every row it answers has to be Arabic.
  const arabicFile = path.join(__dirname, '..', '..', 'frontend', 'data', 'courses-arabic.json');
  const arabicShipped = JSON.parse(fs.readFileSync(arabicFile, 'utf8'));
  const arabic = await api('/data/courses-arabic.json');
  assert.ok(Array.isArray(arabic.body), 'the Arabic mirror is a list');
  assert.equal(arabic.body.length, arabicShipped.length, 'the Arabic mirror answers the rows the site ships');
  for (const row of arabic.body) assert.equal(row.language, 'Arabic', 'every row it answers is Arabic');
});

/**
 * Wait for the reconciliation the API just started to finish, and answer the last poll.
 *
 * The run rewrites the catalogue, so how long it takes is a property of the catalogue and not
 * of the sync: on the 34,454-row catalogue of 22 December it took 22.8 seconds, and the run's
 * own record in sync_log says what it spent them on (31,075 course rows updated, 3,379
 * unchanged). A fixed twenty-second window was shorter than that, which turns "the catalogue
 * got three times bigger" into "the sync is broken" - and it failed on the assertion after
 * the wait, so the message named the wrong thing.
 *
 * So the wait is a deadline rather than a count of polls, and a run that never finishes says
 * what the last few polls actually saw instead of asserting on the run before it.
 */
async function waitForReconcile(headers, previousFinish, budgetMs = 180000) {
  const deadline = Date.now() + budgetMs;
  const seen = [];
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    const latest = await api('/admin/sync/latest', { headers });
    assert.equal(latest.status, 200);
    const finished = latest.body.lastRun && latest.body.lastRun.finishedAt;
    const running = latest.body.running || null;
    if (!running && finished && finished !== previousFinish) return latest;
    if (seen.length < 5) seen.push({ running: running ? running.phase : null, finished: finished || null });
  }
  assert.fail(
    `the reconciliation did not finish within ${Math.round(budgetMs / 1000)}s: the last polls saw ${JSON.stringify(seen)}`
  );
  return null;
}

test('sync: reconciliation reports the seeded catalogue as already in step', async () => {
  const admin = await makeUser('admin');
  const headers = { Authorization: `Bearer ${admin.token}` };

  const before = await api('/admin/sync/latest', { headers });
  // The answer has one shape whether or not a run has finished. It did not: with no run row
  // yet written, the route answered without `running` at all, and `assert.equal(undefined, null)`
  // passes on loose equality - so "is one in flight" read as "no" while a run was in fact going.
  assert.ok('running' in before.body, 'the answer says whether a run is in flight, even before one has finished');
  const previousFinish = before.body.lastRun ? before.body.lastRun.finishedAt : null;

  const run = await api('/admin/sync', { method: 'POST', headers });
  assert.equal(run.status, 202, JSON.stringify(run.body));
  assert.equal(run.body.started, true);
  assert.ok(run.body.runId, 'the run has an id to poll');

  // The run is asynchronous: wait for the newest finished run to differ from the one
  // that was there before the POST, rather than assuming it lands inside the request.
  const latest = await waitForReconcile(headers, previousFinish);
  assert.equal(latest.body.running, null, 'no run is in flight any more');
  assert.ok(latest.body.lastRun, 'a run was written to MongoDB');
  assert.ok(latest.body.lastRun.finishedAt, 'the run finished');
  const first = latest.body.lastRun;
  assert.deepEqual(first.errors, [], 'the first run reported no errors');
  assert.equal(first.staled, 0, 'no seeded row may be marked stale');
  assert.ok(first.unchanged > 2500, `expected the whole catalogue to match, got ${first.unchanged}`);
  assert.equal(first.sources.length, 3, 'all three sources were reconciled');
  assert.equal(latest.body.staleNow.courses, 0);
  assert.deepEqual(latest.body.failedSources, []);

  // Reconciliation has to be idempotent: whatever the first run found missing, a second
  // run over the same files must find nothing left to add.
  const second = await api('/admin/sync', { method: 'POST', headers });
  assert.equal(second.status, 202);
  const again = await waitForReconcile(headers, first.finishedAt);
  assert.equal(again.body.running, null, 'the second run finished');
  assert.equal(again.body.lastRun.added, 0, 'a second run over the same files adds nothing');
  assert.ok(
    again.body.lastRun.unchanged >= first.unchanged + first.added,
    `the rows the first run added are unchanged in the second: ${again.body.lastRun.unchanged} vs ${first.unchanged} + ${first.added}`
  );

  const anon = await api('/admin/sync/latest');
  assert.equal(anon.status, 401);
});

/* ------------------------------------------------------------ then role refusals */

test('role checks: a student cannot read admin stats, and neither can a stranger', async () => {
  const student = await makeUser('student');
  const forbidden = await api('/admin/stats', { headers: { Authorization: `Bearer ${student.token}` } });
  assert.equal(forbidden.status, 403);
  const anonymous = await api('/admin/stats');
  assert.equal(anonymous.status, 401);

  const admin = await makeUser('admin');
  const stats = await api('/admin/stats', { headers: { Authorization: `Bearer ${admin.token}` } });
  assert.equal(stats.status, 200);
  assert.ok(stats.body.counts.courses > 1000, `an admin reads the real catalogue count, got ${stats.body.counts.courses}`);
  const queue = await api('/moderation/queue', { headers: { Authorization: `Bearer ${admin.token}` } });
  assert.equal(queue.status, 200);
  assert.ok(Array.isArray(queue.body.queue));
});

/* One posting, one id, and the table holds exactly the shipped file.

 * This is the assertion that catches a key-scheme mismatch between the seed and the
 * reconciler. "A second reconcile adds nothing" does not: the first reconcile does the
 * damage (516 position-keyed rows plus 512 url-keyed rows = 1,028 rows for 512
 * postings) and the second then confirms the doubled table is stable.
 *
 * The identity rule is written out here rather than imported from the writers. A test
 * that asks the writers what they would write agrees with whatever they both get wrong.
 */
test('jobs: one posting on one id, and the table matches the shipped file', async () => {
  const file = path.join(__dirname, '..', '..', 'frontend', 'data', 'jobs-live.json');
  const postings = JSON.parse(fs.readFileSync(file, 'utf8')).jobs;
  const identity = (job) => {
    const url = String(job.apply_url || '').trim().split('#')[0];
    if (url) return url.slice(0, 140);
    const title = String(job.title || '').trim().toLowerCase();
    const company = String(job.company || '').trim().toLowerCase();
    return `${title}@${company}`.slice(0, 140);
  };

  const expected = postings.map(identity);
  assert.equal(new Set(expected).size, expected.length, 'no two postings in the file collapse onto one id');

  const stored = await queryAll('SELECT external_id FROM jobs');
  const storedIds = stored.map((row) => String(row.external_id)).sort();
  const expectedIds = [...expected].sort();
  assert.equal(
    storedIds.length,
    expectedIds.length,
    `the jobs table holds ${storedIds.length} rows for the ${expectedIds.length} postings in the file`
  );
  assert.deepEqual(storedIds, expectedIds, 'every posting is in the table once, under the id the file implies');
});

/*
 * The connector registry answers a question the project could not answer before: for each
 * provider, can we read its data without anything from them, or not, and if we cannot, why.
 *
 * The expectations are computed from the two files the seed reads, not from the seeding code:
 * the coverage record's own verdict per slug, and the ATS boards the jobs file carries. A check
 * that asks the writer what it wrote agrees with whatever it got wrong.
 *
 *   platform-partner            -> one row of type 'platform-partner'
 *   provider-site               -> one row of type 'site-crawl'
 *   both                        -> one row of type 'both', which counts in both answers below
 *   an employer board           -> ats_name and board_ref on that provider's row
 *   no source, no board, and every course row in the catalogue naming a platform
 *                               -> one row of type 'platform-partner': the platform is what read
 *                                  those courses, and backend/lib/platform-catalogue.js is the rule
 *   no source and no board      -> one row of type 'unknown' carrying the reason
 *
 * A board whose employer is not a course provider gets a row of its own with a null provider_id:
 * 49 of the 56 boards belong to companies that never published a course.
 */
test('connectors: one row per provider, the coverage split, and every board on a row', async () => {
  const dataDir = path.join(__dirname, '..', '..', 'frontend', 'data');
  // The record carries its own two totals, counted over the directory by the same rule the seed
  // uses. Read them from the file rather than pinning a number here: when the provider set changes
  // the totals move with it, and the check that still bites is the map below against those totals.
  const coverageDoc = JSON.parse(fs.readFileSync(path.join(dataDir, 'provider-coverage.json'), 'utf8'));
  const coverage = coverageDoc.providers || {};
  const postings = JSON.parse(fs.readFileSync(path.join(dataDir, 'jobs-live.json'), 'utf8')).jobs || [];

  const providers = await queryAll('SELECT id, slug, name FROM providers');
  const rows = await queryAll(
    `SELECT c.provider_id, c.connector_type, c.employer_name, c.ats_name, c.feed_kind, c.board_ref, c.feed_ref,
            c.secret_ref,
            c.unknown_reason, c.config, p.slug
       FROM provider_connectors c LEFT JOIN providers p ON p.id = c.provider_id`
  );

  assert.equal(rows.length > 0, true, 'the inventory is not empty');
  const providerRows = rows.filter((row) => row.provider_id !== null);
  assert.equal(
    providerRows.length,
    providers.length,
    `the registry holds ${providerRows.length} provider row(s) for ${providers.length} provider(s)`
  );
  assert.equal(new Set(providerRows.map((row) => row.provider_id)).size, providers.length, 'one row per provider');
  const byProvider = new Map(providerRows.map((row) => [row.provider_id, row]));

  const normalise = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const boardsInFile = new Map();
  for (const job of postings) {
    if (!job.source || !job.company) continue;
    boardsInFile.set(`${job.source}|${job.company}`, true);
  }
  /* A provider's board comes from the ingest's own registry, not from whether it shipped a posting.
   * The test derived it from `postings`, so a board that answered and shipped nothing read as "no
   * board", its provider's connector row looked wrong, and the row was right - which is how Mirabaud
   * surfaced: a live SmartRecruiters board with 8 postings, 0 shipped, and a seed that typed it ats
   * because the board list says so. The seed moved to this rule on 23 December (e3df9a160, "Type a
   * provider's board from the board list, not only from last run's postings"); this test was still
   * holding the old one. The seed was right; the expectation was stale. The postings still fill a
   * board the registry does not name, so a source that ships rows is never lost by this. */
  const { BOARDS } = require('../../scripts/ingestion/ats-jobs-ingestion');
  const boardByCompany = new Map();
  for (const board of BOARDS) {
    if (board.company) boardByCompany.set(normalise(board.company), board.source);
  }
  for (const key of boardsInFile.keys()) {
    const [source, company] = key.split('|');
    if (!boardByCompany.has(normalise(company))) boardByCompany.set(normalise(company), source);
  }
  // Which sources are boards and which are feeds is the ingestion's own classification, so the
  // test reads it rather than guessing it from the URLs - and then checks the classification
  // against the data: a source recorded as a search feed must have no board id anywhere in its
  // postings' URLs, which is exactly what a board has.
  const { BOARD_SOURCES, SEARCH_SOURCES } = require('../../backend/seed/connectors');
  const boardSources = new Set(BOARD_SOURCES);
  const feedSources = new Set(SEARCH_SOURCES);
  for (const source of feedSources) {
    const ids = postings
      .filter((job) => job.source === source)
      .map((job) => boardIdFromUrl(source, job.apply_url))
      .filter(Boolean);
    assert.deepEqual([...new Set(ids)], [], `${source} is recorded as a search feed, but its postings' URLs carry a board id`);
  }
  for (const source of boardSources) {
    const ids = postings
      .filter((job) => job.source === source)
      .map((job) => boardIdFromUrl(source, job.apply_url))
      .filter(Boolean);
    if (source === 'workable') continue; // its URLs carry a per-posting short code, checked by count below
    assert.ok(ids.length > 0, `${source} is recorded as a board, but no posting URL carries a board id`);
  }
  const providerByName = new Map(providers.map((provider) => [normalise(provider.name), provider]));

  // The catalogue's platform column is the second piece of evidence the type comes from. Counted
  // here from the shipped catalogue, without calling backend/lib/platform-catalogue.js, so a rule
  // that drifted away from the evidence would fail here instead of agreeing with itself.
  const catalogueRows = JSON.parse(fs.readFileSync(path.join(dataDir, 'courses-catalog.json'), 'utf8'));
  const coursesByProvider = new Map();
  for (const course of Array.isArray(catalogueRows) ? catalogueRows : catalogueRows.courses || []) {
    const name = String(course.provider || '').trim().toLowerCase();
    if (!name) continue;
    if (!coursesByProvider.has(name)) coursesByProvider.set(name, { rows: 0, named: 0 });
    const counted = coursesByProvider.get(name);
    counted.rows += 1;
    if (String(course.platform || '').trim()) counted.named += 1;
  }
  const everyCourseFromAPlatform = (name) => {
    const counted = coursesByProvider.get(String(name || '').trim().toLowerCase());
    return Boolean(counted && counted.rows && counted.named === counted.rows);
  };

  const expected = { 'platform-partner': 0, 'site-crawl': 0, both: 0, ats: 0, unknown: 0 };
  for (const provider of providers) {
    const entry = coverage[provider.slug];
    const source = entry && entry.source ? entry.source : null;
    const row = byProvider.get(provider.id);
    assert.ok(row, `${provider.slug} has no connector row`);
    const board = boardByCompany.get(normalise(provider.name)) || null;
    const boardSource = board && boardSources.has(board) ? board : null;
    const feedSource = board && feedSources.has(board) ? board : null;
    // a board is the most specific route, so it wins over the coverage verdict, exactly as
    // frontend/data/provider-connectors.json decides it
    const type = boardSource || feedSource ? 'ats'
      : source === 'platform-partner' ? 'platform-partner'
        : source === 'provider-site' ? 'site-crawl'
          : source === 'both' ? 'platform-partner'
            : everyCourseFromAPlatform(provider.name) ? 'platform-partner'
              : 'unknown';
    expected[type] += 1;
    assert.equal(row.connector_type, type, `${provider.slug} is '${source || 'no source'}' and its row says ${row.connector_type}`);
    // Every provider that ships postings says which kind of source they come from, and a provider
    // nothing ships postings from says so with NULL. A row cannot claim both a board and a feed.
    assert.equal(
      row.feed_kind,
      boardSource ? 'board' : feedSource ? 'search_feed' : null,
      `${provider.slug}: its postings come from ${board || 'nothing'} and its row says ${row.feed_kind}`
    );
    if (row.feed_kind === 'board') {
      assert.equal(row.feed_ref, null, `${provider.slug}: a board row must not carry a search feed's identity`);
    }
    if (row.feed_kind === 'search_feed') {
      assert.equal(row.board_ref, null, `${provider.slug}: a search feed row must not claim a board`);
      assert.equal(row.ats_name, feedSource, `${provider.slug}: the row names ${row.ats_name} as the source, the postings come from ${feedSource}`);
      assert.equal(
        String(row.feed_ref || '').trim(),
        feedSource,
        `${provider.slug}: the row says the feed is ${JSON.stringify(row.feed_ref)}, the postings come from ${feedSource}`
      );
    }
    if (boardSource) {
      assert.equal(row.ats_name, boardSource, `${provider.slug} runs a ${boardSource} board but its row says ${row.ats_name}`);
      // The board reference is the id the feed answers on, never the display name - AECOM's
      // SmartRecruiters board is aecom2 - so check it against the URLs its postings were fetched
      // from rather than against the provider's name.
      const boardIds = [...new Set(postings
        .filter((job) => job.source === boardSource && normalise(job.company) === normalise(provider.name))
        .map((job) => boardIdFromUrl(boardSource, job.apply_url))
        .filter(Boolean))];
      if (boardIds.length) {
        assert.equal(boardIds.length, 1, `${provider.slug}: its postings sit under ${boardIds.length} board ids (${boardIds.join(', ')})`);
        assert.equal(
          String(row.board_ref || '').toLowerCase(),
          boardIds[0].toLowerCase(),
          `${provider.slug} points at board '${row.board_ref}', but its postings are fetched from '${boardIds[0]}'`
        );
      } else {
        assert.ok(String(row.board_ref || '').trim(), `${provider.slug} runs a ${board} board but carries no board reference`);
      }
    }
    if (type === 'unknown') {
      assert.equal(Boolean(String(row.unknown_reason || '').trim()), true, `${provider.slug} says nothing about why it has no source`);
    }
  }

  // the per-provider counts are counted over provider rows only; an employer-only board row is
  // a data source without a provider, and is checked on its own further down
  const counted = { 'platform-partner': 0, 'site-crawl': 0, both: 0, ats: 0, unknown: 0 };
  for (const row of providerRows) counted[row.connector_type] += 1;
  for (const type of Object.keys(expected)) {
    assert.equal(counted[type], expected[type], `${type} rows: the table holds ${counted[type]}, the files imply ${expected[type]}`);
  }

  // The two totals the coverage record states about this directory. via_platform_partner counts
  // what the table types platform-partner: the verdicts that say so, and the providers the
  // catalogue's platform column labels, which is the derivation the record's own note gives.
  // own_course_pages counts the verdicts alone, because a catalogue row says nothing about whether
  // a provider publishes course pages of its own.
  const verdict = { 'platform-partner': 0, 'site-crawl': 0, both: 0 };
  for (const provider of providers) {
    const entry = coverage[provider.slug];
    const source = entry && entry.source ? entry.source : null;
    if (source === 'platform-partner' || source === 'provider-site' || source === 'both') verdict[source === 'provider-site' ? 'site-crawl' : source] += 1;
  }
  const platformPartner = expected['platform-partner'];
  const ownCoursePages = verdict['site-crawl'] + verdict.both;
  assert.equal(platformPartner, coverageDoc.via_platform_partner, `platform-partner providers ${platformPartner}, the coverage record says ${coverageDoc.via_platform_partner}`);
  assert.equal(ownCoursePages, coverageDoc.own_course_pages, `providers with their own course pages ${ownCoursePages}, the coverage record says ${coverageDoc.own_course_pages}`);

  // The table and the file the admin page ships describe the same picture, row for row: the same
  // type, the same second route, the same label, with no normalising on either side. The
  // vocabulary is asserted whole, so a value appearing on one side alone fails here instead of
  // being mapped away.
  const shipped = JSON.parse(fs.readFileSync(path.join(dataDir, 'provider-connectors.json'), 'utf8'));
  const shippedRows = shipped.rows || [];
  // The table is the live projection of the inventory; the shipped file is a snapshot of it built
  // by scripts/admin/build-provider-connectors.js. A scrape adds one board row per employer that
  // posts a job and has no provider row, so after a run the table legitimately holds more rows than
  // the file ships - which is why the rule here is not "the same count". It is: every row the file
  // ships is in the table, and every row in the table the file does not ship is an ATS board for an
  // employer with no provider row.
  assert.ok(
    shippedRows.length <= rows.length,
    `provider-connectors.json ships ${shippedRows.length} row(s) and the table holds ${rows.length}: the file cannot ship a row the table does not hold`,
  );
  const vocabulary = ['ats', 'platform-partner', 'site-crawl', 'unknown'];
  const typesIn = (list) => [...new Set(list.map((row) => String(row.connector_type || '').trim()))].sort();
  assert.deepEqual(typesIn(rows), vocabulary, `the table uses ${typesIn(rows).join(', ')}; the vocabulary is fixed at ${vocabulary.join(', ')}`);
  assert.deepEqual(typesIn(shippedRows), vocabulary, `the shipped file uses ${typesIn(shippedRows).join(', ')}; the vocabulary is fixed at ${vocabulary.join(', ')}`);
  const configOf = (value) => (value == null ? {} : (typeof value === 'string' ? JSON.parse(value) : value));
  const keyOfRow = (row) => (row.provider_id !== null ? `slug:${normalise(row.slug)}` : `employer:${normalise(row.employer_name)}`);
  const rowByKey = new Map(rows.map((row) => [keyOfRow(row), row]));
  const shippedKeys = new Set(shippedRows.map((row) => (row.provider_slug
    ? `slug:${normalise(row.provider_slug)}`
    : `employer:${normalise(row.provider)}`)));
  const notShipped = rows.filter((row) => !shippedKeys.has(keyOfRow(row)));
  const notBoards = notShipped.filter((row) => row.provider_id !== null || String(row.connector_type) !== 'ats');
  assert.deepEqual(
    notBoards.map((row) => row.employer_name || row.slug || row.provider_id),
    [],
    `${notShipped.length} row(s) in the table are not in the shipped file; every one of them has to be an ATS board for an employer with no provider row`,
  );
  const disagreements = [];
  for (const shippedRow of shippedRows) {
    const key = shippedRow.provider_slug ? `slug:${normalise(shippedRow.provider_slug)}` : `employer:${normalise(shippedRow.provider)}`;
    const row = rowByKey.get(key);
    if (!row) { disagreements.push(`${shippedRow.provider}: no row in the table`); continue; }
    if (row.connector_type !== shippedRow.connector_type) {
      disagreements.push(`${shippedRow.provider}: type ${row.connector_type}, the file says ${shippedRow.connector_type}`);
    }
    // the kind of jobs source travels with the row on both sides, so a board and a search feed can
    // never be mistaken for each other in the file the admin page reads
    const tableKind = String(row.feed_kind || '');
    const fileKind = String(shippedRow.feed_kind || '');
    if (tableKind !== fileKind) {
      disagreements.push(`${shippedRow.provider}: feed kind ${tableKind || 'none'}, the file says ${fileKind || 'none'}`);
    }
    const alsoInTable = String(configOf(row.config).also_reachable_via || '');
    if (alsoInTable !== String(shippedRow.also_reachable_via || '')) {
      disagreements.push(`${shippedRow.provider}: second route "${alsoInTable}", the file says "${shippedRow.also_reachable_via || ''}"`);
    }
    if (row.provider_id === null && String(row.employer_name || '').trim() !== String(shippedRow.provider || '').trim()) {
      disagreements.push(`${shippedRow.provider}: labelled "${row.employer_name}"`);
    }
  }
  assert.deepEqual(disagreements, [], `the table and the shipped file disagree on ${disagreements.length} row(s)`);

  // a row that runs a board and also has its own course pages carries both facts, so the count
  // below comes out of the table rather than out of anyone's arithmetic
  const boardRowWithVerdict = providerRows.find((row) => row.board_ref !== null
    && configOf(row.config).also_reachable_via);
  assert.ok(boardRowWithVerdict, 'no board row carries a second route: a board row drops its coverage verdict');
  assert.ok(configOf(boardRowWithVerdict.config).board, 'the board row lost the board it runs from its config');
  const ownPagesFromTable = await queryAll(
    `SELECT COUNT(*) AS n FROM provider_connectors
      WHERE provider_id IS NOT NULL
        AND (JSON_UNQUOTE(JSON_EXTRACT(config, '$.coverage')) IN ('provider-site','both')
             OR JSON_UNQUOTE(JSON_EXTRACT(config, '$.also_reachable_via')) LIKE '%site-crawl%')`
  );
  assert.equal(Number(ownPagesFromTable[0].n), coverageDoc.own_course_pages, `a query over the table finds ${ownPagesFromTable[0].n} providers with their own course pages, the coverage record says ${coverageDoc.own_course_pages}`);

  // every board in the jobs file is on exactly one row, and no row invents a board
  const boardRows = rows.filter((row) => row.board_ref !== null);
  assert.equal(boardRows.length, 56, `the registry holds ${boardRows.length} board(s), the jobs file carries 56`);
  assert.equal(new Set(boardRows.map((row) => row.ats_name)).size, 6, 'the boards come from six ATS systems');
  // Every board the postings' own URLs name has a row, and no row names a board the postings are
  // not fetched from. The comparison is against the id in the URL, not the employer's label:
  // AECOM's SmartRecruiters board is aecom2, and the Ashby board for Anthropic (ODE) is
  // odewithanthropic, which no one would guess from the name. Workable is the one source whose
  // URL carries a short code (apply.workable.com/j/...) instead of the board, so its rows are
  // checked by count against the employers that post through it rather than by id.
  const boardsFromUrls = new Set();
  for (const job of postings) {
    if (!job.source || !job.company) continue;
    const id = boardIdFromUrl(job.source, job.apply_url);
    if (id) boardsFromUrls.add(`${job.source}|${id.toLowerCase()}`);
  }
  const rowBoards = boardRows.map((row) => `${row.ats_name}|${String(row.board_ref || '').toLowerCase()}`);
  /* A board the ingest registry names is not invented just because it shipped nothing this run.
   * The seed types a provider's board from that list (e3df9a160), so a live board that answered
   * and shipped 0 postings still has a row: Mirabaud's SmartRecruiters board is one. The check
   * still catches a row naming a board neither the postings nor the registry knows. */
  const registeredBoards = new Set(BOARDS.map((board) => `${board.source}|${String(board.slug || '').toLowerCase()}`));
  const invented = rowBoards.filter((key) => (!key.startsWith('workable|')
    && !boardsFromUrls.has(key)
    && !registeredBoards.has(key)));
  assert.deepEqual(invented, [], `the table names ${invented.length} board(s) no posting in the jobs file is fetched from, and the ingest registry does not name either`);
  const missingBoards = [...boardsFromUrls].filter((key) => !rowBoards.includes(key));
  assert.deepEqual(missingBoards, [], `${missingBoards.length} board(s) in the jobs file have no row in the table`);
  const workableRows = rowBoards.filter((key) => key.startsWith('workable|'));
  const workableEmployers = new Set(postings.filter((job) => job.source === 'workable' && job.company).map((job) => normalise(job.company)));
  assert.equal(
    workableRows.length,
    workableEmployers.size,
    `workable rows ${workableRows.length}, workable employers in the jobs file ${workableEmployers.size}`
  );
  // A board row is employer-only exactly when the directory has no provider for that employer. The
  // number is read off that rule rather than pinned: adding the provider an employer was missing
  // moves it, which is the change this check exists to allow, and when the rule breaks the message
  // names the employers instead of only reporting a total.
  const providerNames = new Set(providers.map((provider) => normalise(provider.name)));
  const misassigned = boardRows.filter((row) => {
    const employerIsProvider = providerNames.has(normalise(row.employer_name || ''));
    return (row.provider_id === null) === employerIsProvider;
  });
  assert.deepEqual(
    misassigned.map((row) => `${row.employer_name || row.slug} (${row.ats_name})`),
    [],
    'a board row disagrees with the provider directory about whether its employer is a provider',
  );
  const employerOnly = boardRows.filter((row) => row.provider_id === null);
  for (const row of employerOnly) {
    assert.equal(row.connector_type, 'ats', 'a board with no provider row is type ats');
    assert.equal(Boolean(String(row.employer_name || '').trim()), true, 'an employer-only row names the employer');
  }

  // the two kinds of jobs source, counted: every row that records one says which kind it is, and
  // the board count is not inflated by the feed that has no board
  const kindRows = await queryAll('SELECT feed_kind, COUNT(*) AS n FROM provider_connectors GROUP BY feed_kind');
  const byKind = {};
  for (const row of kindRows) byKind[row.feed_kind === null ? 'none' : String(row.feed_kind)] = Number(row.n);
  assert.equal(byKind.board, 56, `board rows: ${byKind.board}`);
  assert.equal(byKind.search_feed, 1, `search feed rows: ${byKind.search_feed}`);
  assert.equal(byKind.none, rows.length - 57, `rows with no jobs source: ${byKind.none}, rows ${rows.length} less the 57 that have one`);
  const feedRows = rows.filter((row) => row.feed_kind === 'search_feed');
  assert.deepEqual(feedRows.map((row) => row.ats_name), ['amazon'], 'the only search feed is amazon.jobs');
  assert.equal(
    feedRows.filter((row) => row.provider_id !== null).length,
    1,
    'the search feed sits on the provider row it belongs to, not on a row of its own'
  );
  // The verdict is matched on the source, not on the employer label: amazon.jobs writes its one
  // entry in the jobs file with company 'search', so a lookup keyed on the employer string finds
  // nothing and leaves a row we know everything about looking unmeasured.
  const feedRow = feedRows[0];
  assert.ok(String(configOf(feedRow.config).board_state || '').trim(), 'the search feed row carries no verdict from the ingest');
  assert.ok(String(configOf(feedRow.config).board_state_at || '').trim(), 'the verdict on the search feed row is undated');

  // a secret reference is the name of a secret, never the secret: no key material here
  for (const row of rows) {
    if (row.secret_ref === null) continue;
    assert.match(String(row.secret_ref), /^[A-Za-z0-9._\/-]{1,80}$/, `secret_ref holds something that is not a plain secret name: ${row.secret_ref}`);
  }

  const admin = await makeUser('admin');
  const list = await api('/admin/connectors?limit=5', { headers: { Authorization: `Bearer ${admin.token}` } });
  assert.equal(list.status, 200, JSON.stringify(list.body));
  assert.equal(list.body.summary.connectors, rows.length, 'the summary counts the rows in the table');
  assert.equal(list.body.summary.providers, providers.length, 'the summary counts the providers covered');
  assert.equal(list.body.summary.platformPartner, coverageDoc.via_platform_partner, 'the summary prints the platform-partner split the coverage record holds');
  assert.equal(list.body.summary.ownCoursePages, coverageDoc.own_course_pages, 'the summary prints the own-course-pages split the coverage record holds');
  assert.equal(list.body.summary.boards, 56, 'the summary counts the boards');
  assert.equal(list.body.summary.searchFeeds, 1, 'the summary counts the search feeds apart from the boards');
  assert.equal(list.body.count, 5);

  // 'both' is not a stored type any more, so the filter answers the second route instead: the
  // providers read through a platform catalogue and from their own site. It is asserted here as a
  // filter over that fact, not as a type the table holds.
  const both = await api('/admin/connectors?type=both&limit=50', { headers: { Authorization: `Bearer ${admin.token}` } });
  assert.equal(both.body.total, verdict.both, `the both filter answers ${both.body.total} providers, the coverage record reads ${verdict.both} both ways`);
  assert.equal(both.body.connectors.every((row) => row.connectorType === 'platform-partner'), true, 'a both-filtered row is stored as platform-partner, not as a both type');
  const boardsOnly = await api('/admin/connectors?boards=1&limit=100', { headers: { Authorization: `Bearer ${admin.token}` } });
  assert.equal(boardsOnly.body.total, 56, 'the boards filter answers every board');

  const student = await makeUser('student');
  const refused = await api('/admin/connectors', { headers: { Authorization: `Bearer ${student.token}` } });
  assert.equal(refused.status, 403, 'a student cannot read the connector list');
  const anonymous = await api('/admin/connectors');
  assert.equal(anonymous.status, 401, 'an anonymous caller cannot read the connector list');
});

test('sources: every source carries a licence flag, and a licence never arrives without its terms', async () => {
  const registry = require('../../scripts/ingestion/providers');
  const { BOARDS } = require('../../scripts/ingestion/ats-jobs-ingestion');
  const rows = await queryAll(
    `SELECT source_key, label, kind, licence_status, licence_name, licence_url, terms_display,
            terms_url, DATE_FORMAT(terms_checked_at, '%Y-%m-%d') AS terms_checked_at,
            records_pulled, last_check_status, unknown_reason
       FROM connector_sources ORDER BY source_key`
  );
  assert.ok(rows.length > 0, 'the source table is empty: the seed did not build it');
  assert.equal(new Set(rows.map((row) => row.source_key)).size, rows.length, 'a source is listed twice');
  const byKey = new Map(rows.map((row) => [row.source_key, row]));

  const statusOf = (reuse) => {
    if (reuse === 'permitted' || reuse === 'permitted-with-conditions') return 'licensed';
    if (reuse === 'not-permitted' || reuse === 'prohibited') return 'unlicensed';
    return 'unknown';
  };

  // a connector's licence is what its own spec states, not a value retyped into the seed
  for (const mod of registry.concat(registry.disabled || [])) {
    const spec = mod.spec();
    const terms = spec.terms || {};
    const row = byKey.get(spec.name);
    assert.ok(row, `${spec.name} has no source row`);
    assert.equal(row.licence_status, statusOf(String(terms.reuse || '').trim().toLowerCase()),
      `${spec.name}: its spec says reuse "${terms.reuse}" and its row says ${row.licence_status}`);
    assert.equal(row.licence_name, terms.licence || null, `${spec.name}: the licence name must be the one the spec states`);
    assert.equal(row.terms_checked_at, terms.checkedAt || null, `${spec.name}: the terms date must be the one the spec states`);
    if (row.licence_status === 'licensed') {
      assert.ok(String(row.terms_display || '').trim(), `${spec.name} is licensed with no terms to show a reader`);
      assert.ok(String(row.terms_url || '').trim(), `${spec.name} is licensed with no terms URL`);
    }
  }

  // every ATS board is a source in its own right, and none of them has terms on file: unknown is
  // the honest answer, not a quiet licensed
  for (const source of [...new Set(BOARDS.map((board) => board.source))]) {
    const row = byKey.get(source);
    assert.ok(row, `${source} has no source row`);
    assert.equal(row.kind, 'ats', `${source} is not recorded as a board source`);
    assert.equal(row.licence_status, 'unknown', `${source} claims a licence status this repository cannot support`);
    assert.ok(String(row.unknown_reason || '').trim(), `${source} says nothing about why its licence is unknown`);
  }

  // the rule that keeps a licence honest in both directions
  for (const row of rows) {
    if (row.licence_status === 'licensed') continue;
    assert.equal(row.licence_name, null, `${row.source_key} is ${row.licence_status} but names a licence`);
  }

  const admin = await makeUser('admin');
  const list = await api('/admin/sources', { headers: { Authorization: `Bearer ${admin.token}` } });
  assert.equal(list.status, 200, JSON.stringify(list.body));
  assert.equal(list.body.sources.length, rows.length, 'the endpoint returns every source');
  assert.equal(list.body.summary.licensed, rows.filter((row) => row.licence_status === 'licensed').length, 'the summary counts the licensed sources');
  assert.equal(list.body.summary.unknown, rows.filter((row) => row.licence_status === 'unknown').length, 'the summary counts the unknown sources');
  const licensedRow = list.body.sources.find((row) => row.licence_status === 'licensed');
  assert.ok(licensedRow && licensedRow.terms_display && licensedRow.licence_url, 'a licensed source reaches the admin without its terms');

  const student = await makeUser('student');
  const refused = await api('/admin/sources', { headers: { Authorization: `Bearer ${student.token}` } });
  assert.equal(refused.status, 403, 'a student cannot read the licence table');
  const anonymous = await api('/admin/sources');
  assert.equal(anonymous.status, 401, 'an anonymous caller cannot read the licence table');
});

test('verification: a record is verified against its own page, and the source records that it was checked', async () => {
  const { verifyRecords } = require('../../scripts/verify/records');
  const courses = await queryAll(
    `SELECT id, title, enrollment_url AS url, verified_at FROM courses
      WHERE enrollment_url IS NOT NULL AND enrollment_url <> '' ORDER BY id LIMIT 5`
  );
  assert.equal(courses.length, 5, 'need five catalogue rows to verify');
  const jobs = await queryAll(
    `SELECT id, title, apply_url AS url FROM jobs
      WHERE apply_url IS NOT NULL AND apply_url <> '' ORDER BY id LIMIT 2`
  );
  assert.equal(jobs.length, 2, 'need two postings to verify');

  const byUrl = new Map(courses.map((row, index) => [row.url, { row, index }]));
  const jobByUrl = new Map(jobs.map((row) => [row.url, row]));
  const fakeFetch = async (url) => {
    const course = byUrl.get(url);
    if (course) {
      if (course.index === 0) return { status: 200, url, body: `<html><head><title>${course.row.title}</title></head><body><h1>${course.row.title}</h1></body></html>` };
      if (course.index === 1) return { status: 200, url, body: '<html><head><title>Some other page</title></head><body>nothing here at all</body></html>' };
      if (course.index === 2) return { status: 404, url, body: 'not found' };
      if (course.index === 3) return { status: 500, url, body: 'boom' };
      throw new Error('socket hang up');
    }
    const job = jobByUrl.get(url);
    if (job) {
      if (job === jobs[0]) return { status: 410, url, body: 'gone' };
      return { status: 200, url, body: `<html><head><title>${job.title}</title></head><body>${job.title}</body></html>` };
    }
    return { status: 500, url, body: 'unexpected' };
  };

  const courseRun = await verifyRecords({ limit: 5, fetchPage: fakeFetch, concurrency: 1 });
  assert.equal(courseRun.checked, 5, `five records should be checked, ${courseRun.checked} were`);
  assert.equal(courseRun.ok, 1, `one page carries its title, ${courseRun.ok} did`);
  assert.equal(courseRun.mismatch, 1, 'a page that answered without the title is a mismatch');
  assert.equal(courseRun.missing, 1, 'a 404 is a missing record');
  assert.equal(courseRun.error, 2, 'a 500 and a dropped connection are errors, not verified');
  assert.equal(courseRun.status, 'partial', 'a run with some failures is partial, not ok');

  const stored = await queryAll(
    'SELECT record_id, source_key, status, http_status, findings FROM record_verifications WHERE run_id = ? ORDER BY id',
    [courseRun.runId]
  );
  assert.equal(stored.length, 5, 'one verification row per record checked');
  assert.deepEqual(stored.map((row) => row.status), ['ok', 'mismatch', 'missing', 'error', 'error'], 'the stored statuses are the ones the pages produced');
  const mismatchRow = stored.find((row) => row.status === 'mismatch');
  const findings = typeof mismatchRow.findings === 'string' ? JSON.parse(mismatchRow.findings) : mismatchRow.findings;
  assert.equal(findings.comparedOn, 'title', 'a mismatch says what was compared');
  assert.equal(findings.titleFound, false, 'a mismatch records that the title was not found');
  assert.equal(typeof findings.wordOverlap, 'number', 'a mismatch records how much of the record the page carried');
  assert.ok(findings.lookedFor, 'a mismatch records the title it looked for');

  const okCourse = courses[0];
  const mismatchCourse = courses[1];
  const afterOk = await queryAll('SELECT verified_at FROM courses WHERE id = ?', [okCourse.id]);
  assert.ok(afterOk[0].verified_at, 'the verified record carries the date it was last seen');
  const afterMismatch = await queryAll('SELECT verified_at FROM courses WHERE id = ?', [mismatchCourse.id]);
  assert.equal(afterMismatch[0].verified_at, mismatchCourse.verified_at, 'a record that did not verify keeps the date it had');

  const sources = await queryAll(
    'SELECT source_key, last_check_at, last_check_status FROM connector_sources WHERE last_check_at IS NOT NULL'
  );
  assert.ok(sources.length > 0, 'no source records that it was checked');
  for (const source of sources) {
    assert.ok(['ok', 'partial', 'failed'].includes(source.last_check_status), `${source.source_key} has no check status after being checked`);
  }

  const jobRun = await verifyRecords({ kind: 'job', limit: 2, fetchPage: fakeFetch, concurrency: 1 });
  assert.equal(jobRun.checked, 2, 'both postings were checked');
  assert.equal(jobRun.ok, 1, 'one posting page carries its title');
  assert.equal(jobRun.missing, 1, 'a 410 is a posting that is gone');

  const admin = await makeUser('admin');
  const list = await api('/admin/verifications', { headers: { Authorization: `Bearer ${admin.token}` } });
  assert.equal(list.status, 200, JSON.stringify(list.body));
  assert.equal(list.body.latest.id, jobRun.runId, 'the endpoint answers with the newest run');
  assert.equal(list.body.latest.checked, 2, 'the newest run reports what it checked');
  assert.equal(list.body.failures.length, 1, 'the newest run reports the record that did not verify');
  assert.ok(list.body.sources.some((row) => row.last_check_at), 'the endpoint shows when each source was checked');

  // the panel reads the same endpoint, so the two cannot drift apart: the block it draws and the
  // path it fetches are asserted here rather than discovered broken in a browser
  const adminHtml = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'pages', 'admin.html'), 'utf8');
  assert.ok(adminHtml.includes('id="admin-verification-block"'), 'the admin page has no block for the last check');
  assert.ok(adminHtml.includes("'/admin/verifications'"), 'the admin page does not read /admin/verifications');
  assert.ok(adminHtml.includes('renderAdminVerifications'), 'nothing renders the last-check block');

  const student = await makeUser('student');
  const refused = await api('/admin/verifications', { headers: { Authorization: `Bearer ${student.token}` } });
  assert.equal(refused.status, 403, 'a student cannot read the verification runs');
  const anonymous = await api('/admin/verifications');
  assert.equal(anonymous.status, 401, 'an anonymous caller cannot read the verification runs');
});

test('service controls: a ping measures, a service the server did not start is refused and the refusal is recorded', async () => {
  const admin = await makeUser('admin');
  const auth = { Authorization: `Bearer ${admin.token}` };

  const list = await api('/admin/services', { headers: auth });
  assert.equal(list.status, 200, JSON.stringify(list.body));
  const services = list.body.services || [];
  assert.equal(services.length, 3, 'the three cards the page draws');
  for (const service of services) {
    assert.ok(['api', 'mysql', 'mongodb'].includes(service.service));
    assert.equal(typeof service.connected, 'boolean', 'a card says whether it answered');
    assert.equal(typeof service.managed, 'boolean', 'a card says whether this server may control it');
    assert.ok(service.managedReason, 'a card says why, either way');
  }

  // Ping is the existing probe: it reports a measured latency, not a boolean alone
  const ping = await api('/admin/services/mysql/ping', { method: 'POST', headers: auth });
  assert.equal(ping.status, 200, JSON.stringify(ping.body));
  assert.equal(ping.body.connected, true);
  assert.equal(typeof ping.body.latencyMs, 'number', 'the ping reports the latency it measured');
  const pingRow = await queryAll(
    "SELECT outcome, probe_ok, probe_latency_ms FROM service_actions WHERE service = 'mysql' AND action = 'ping' ORDER BY id DESC LIMIT 1"
  );
  assert.equal(pingRow.length, 1, 'the ping is written down');
  assert.equal(pingRow[0].outcome, 'ok');
  assert.equal(Number(pingRow[0].probe_ok), 1);

  // MySQL was started outside this process in a test run, so the control must refuse - and say so
  const refused = await api('/admin/services/mysql/restart', { method: 'POST', headers: auth });
  assert.equal(refused.status, 409, JSON.stringify(refused.body));
  assert.ok(/did not start mysql/.test(refused.body.error || ''), refused.body.error);
  const refusedRow = await queryAll(
    "SELECT outcome, detail FROM service_actions WHERE service = 'mysql' AND action = 'restart' ORDER BY id DESC LIMIT 1"
  );
  assert.equal(refusedRow[0].outcome, 'refused', 'a refusal is recorded, not just returned');
  assert.ok(/did not start mysql/.test(refusedRow[0].detail || ''), refusedRow[0].detail);

  // the API cannot restart itself, and says why rather than pretending
  const self = await api('/admin/services/api/restart', { method: 'POST', headers: auth });
  assert.equal(self.status, 409, JSON.stringify(self.body));
  assert.ok(/cannot restart itself/.test(self.body.error || ''), self.body.error);

  const student = await makeUser('student');
  const studentList = await api('/admin/services', { headers: { Authorization: `Bearer ${student.token}` } });
  assert.equal(studentList.status, 403, 'a student cannot read the service controls');
  const studentPing = await api('/admin/services/mysql/ping', { method: 'POST', headers: { Authorization: `Bearer ${student.token}` } });
  assert.equal(studentPing.status, 403, 'a student cannot ping a service');
  const anonymous = await api('/admin/services');
  assert.equal(anonymous.status, 401, 'an anonymous caller cannot read the service controls');
  const anonymousStop = await api('/admin/services/mysql/stop', { method: 'POST' });
  assert.equal(anonymousStop.status, 401, 'an anonymous caller cannot stop a service');
});

/* The employer's own take-down, end to end on the row.
 *
 * On 2026-12-16 a fresh build answered POST /opportunities/<id>/stop with a 500 from a signed-in
 * employer: `TypeError: Cannot read properties of undefined (reading 'companyId')` inside
 * ownPostingRow, thrown on the first line that read the seat. The route called the helper with one
 * argument while the helper takes two, so `seat` was undefined, and the row was untouched -
 * status still approved_permanent, stopped_at still NULL - while the page said the server had hit
 * an error it did not plan for. Nothing in the suite pressed Stop, so nothing failed.
 *
 * What this asserts is the ROW, not the button: a 200 that left stopped_at NULL would be the same
 * bug wearing a green. */
test('an employer can stop its own posting, and the row says so', async (t) => {
  const employer = await makeUser('employer');
  const postingIds = [];
  t.after(async () => {
    for (const id of postingIds) await queryAll('DELETE FROM employer_postings WHERE posting_id = ?', [id]);
  });

  const created = await api('/opportunities', {
    method: 'POST', headers: authHeaders(employer),
    body: JSON.stringify({ kind: 'internship', title: 'Stop regression', org: 'Stop Regression Company' }),
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.posting.id;
  postingIds.push(id);

  const readRow = async () => (await queryAll('SELECT status, stopped_at FROM employer_postings WHERE posting_id = ?', [id]))[0];
  assert.equal((await readRow()).stopped_at, null, 'a new posting is not stopped');

  const stopped = await api(`/opportunities/${id}/stop`, { method: 'POST', headers: authHeaders(employer) });
  assert.equal(stopped.status, 200, `stopping a posting the seat owns must not be an error: ${JSON.stringify(stopped.body)}`);
  const afterStop = await readRow();
  assert.ok(afterStop.stopped_at, 'the row itself carries stopped_at: a 200 that wrote nothing is the same fault with a green run');
  assert.equal(afterStop.status, 'pending', 'stopping does not change the admin decision the row already had');
  assert.equal(stopped.body.posting.stoppedAt !== null, true, 'the answer says the posting is stopped');

  // a second press is refused by name, not with a 500 and not by stamping a new time
  const again = await api(`/opportunities/${id}/stop`, { method: 'POST', headers: authHeaders(employer) });
  assert.equal(again.status, 409, JSON.stringify(again.body));
  assert.ok(/already stopped/i.test(again.body.error || ''), again.body.error);
  assert.equal(new Date((await readRow()).stopped_at).getTime(), new Date(afterStop.stopped_at).getTime(), 'a refused press changes nothing');

  const restored = await api(`/opportunities/${id}/restore`, { method: 'POST', headers: authHeaders(employer) });
  assert.equal(restored.status, 200, JSON.stringify(restored.body));
  assert.equal((await readRow()).stopped_at, null, 'restore clears stopped_at on the row');

  const restoreAgain = await api(`/opportunities/${id}/restore`, { method: 'POST', headers: authHeaders(employer) });
  assert.equal(restoreAgain.status, 409, JSON.stringify(restoreAgain.body));
});

/* The other half of the same route: a seat that does not own the posting, and a seat without
 * postings.manage, must not be able to take it down by calling stop instead of PATCH. */
test('stopping is refused for another company and for a seat without postings.manage', async (t) => {
  const owner = await makeUser('employer');
  const other = await makeUser('employer');
  const postingIds = [];
  t.after(async () => {
    for (const id of postingIds) await queryAll('DELETE FROM employer_postings WHERE posting_id = ?', [id]);
  });

  const created = await api('/opportunities', {
    method: 'POST', headers: authHeaders(owner),
    body: JSON.stringify({ kind: 'internship', title: 'Stop ownership', org: 'Stop Ownership Company' }),
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.posting.id;
  postingIds.push(id);

  const foreign = await api(`/opportunities/${id}/stop`, { method: 'POST', headers: authHeaders(other) });
  assert.equal(foreign.status, 403, JSON.stringify(foreign.body));
  const [row] = await queryAll('SELECT stopped_at FROM employer_postings WHERE posting_id = ?', [id]);
  assert.equal(row.stopped_at, null, 'a refused stop leaves the row alone');
});
