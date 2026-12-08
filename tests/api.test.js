'use strict';
/**
 * API tests against the real server, real MySQL and real MongoDB.
 *
 *   npm test          (the databases must be running; the suite seeds nothing,
 *                      it only reads the seeded catalogue and writes test users
 *                      which it deletes afterwards)
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const env = require('../backend/config/env');
const { createApp } = require('../backend/app');
const mongo = require('../backend/db/mongo');
const { pool, queryAll } = require('../backend/db/mysql');

let server;
let base;
const createdUserIds = [];

test.before(async () => {
  await mongo.connect();
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

test.after(async () => {
  for (const id of createdUserIds) {
    await queryAll('DELETE FROM users WHERE id = ?', [id]);
  }
  await new Promise((resolve) => server.close(resolve));
  await mongo.close();
  await pool.end();
});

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

async function makeUser(role = 'student') {
  const email = `test-${role}-${crypto.randomBytes(4).toString('hex')}@huntyourtrack.test`;
  const password = 'TestPass123!';
  const hash = await bcrypt.hash(password, 4);
  const result = await queryAll(
    `INSERT INTO users (uuid, email, password_hash, full_name, role) VALUES (?, ?, ?, ?, ?)`,
    [crypto.randomUUID(), email, hash, `Test ${role}`, role]
  );
  createdUserIds.push(result.insertId);
  const login = await api('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200, `login failed for ${email}`);
  return { email, password, token: login.body.token, id: result.insertId };
}

test('health reports both databases connected', async () => {
  const { status, body } = await api('/health');
  assert.equal(status, 200);
  assert.equal(body.status, 'ok');
  assert.equal(body.db.mysql.connected, true);
  assert.equal(body.db.mongodb.connected, true);
  assert.ok(body.db.mysql.tables >= 20);
});

test('course catalogue paginates and filters', async () => {
  const page1 = await api('/courses?limit=5&page=1');
  assert.equal(page1.status, 200);
  assert.equal(page1.body.courses.length, 5);
  assert.ok(page1.body.total > 1000);
  assert.equal(page1.body.totalPages, Math.ceil(page1.body.total / 5));

  const page2 = await api('/courses?limit=5&page=2');
  assert.notEqual(page1.body.courses[0].id, page2.body.courses[0].id);

  const filtered = await api('/courses?track=cybersecurity&limit=3');
  assert.equal(filtered.status, 200);
  assert.ok(filtered.body.total > 0 && filtered.body.total < page1.body.total);
  for (const course of filtered.body.courses) assert.equal(course.track, 'cybersecurity');

  const searched = await api('/courses?q=python&limit=3');
  assert.ok(searched.body.total > 0);
});

test('course detail returns provider and MongoDB document', async () => {
  const list = await api('/courses?limit=1');
  const id = list.body.courses[0].id;
  const { status, body } = await api(`/courses/${id}`);
  assert.equal(status, 200);
  assert.equal(body.course.id, id);
  assert.ok(body.detail && body.detail.externalId === id);
  assert.ok(Array.isArray(body.related));

  const missing = await api('/courses/does-not-exist-xyz');
  assert.equal(missing.status, 404);
});

test('providers list and detail', async () => {
  const list = await api('/providers?limit=3&sort=courses');
  assert.equal(list.status, 200);
  assert.ok(list.body.total > 5000);
  const slug = list.body.providers[0].slug;
  const detail = await api(`/providers/${slug}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.provider.slug, slug);
  assert.ok(Array.isArray(detail.body.courses));
});

test('internships and jobs', async () => {
  const internships = await api('/internships?limit=2');
  assert.equal(internships.status, 200);
  assert.ok(internships.body.total > 0);
  const jobs = await api('/jobs?limit=2');
  assert.equal(jobs.status, 200);
  assert.ok(jobs.body.total > 0);
});

test('auth: register, me, logout and re-use of a dead token', async () => {
  const email = `test-reg-${crypto.randomBytes(4).toString('hex')}@huntyourtrack.test`;
  const register = await api('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Register Test', email, password: 'TestPass123!' }),
  });
  assert.equal(register.status, 201);
  assert.equal(register.body.user.email, email);
  const token = register.body.token;
  const row = await queryAll('SELECT id FROM users WHERE email = ?', [email]);
  createdUserIds.push(row[0].id);

  const me = await api('/auth/me', { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(me.status, 200);
  assert.equal(me.body.user.email, email);

  const duplicate = await api('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Register Test', email, password: 'TestPass123!' }),
  });
  assert.equal(duplicate.status, 409);

  const logout = await api('/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  assert.equal(logout.status, 200);
  const afterLogout = await api('/auth/me', { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(afterLogout.status, 401);

  const badLogin = await api('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'wrong-password' }),
  });
  assert.equal(badLogin.status, 401);
});

test('role checks: student cannot read admin stats', async () => {
  const student = await makeUser('student');
  const forbidden = await api('/admin/stats', { headers: { Authorization: `Bearer ${student.token}` } });
  assert.equal(forbidden.status, 403);
  const anonymous = await api('/admin/stats');
  assert.equal(anonymous.status, 401);
});

test('admin stats and moderation queue are readable by an admin', async () => {
  const admin = await makeUser('admin');
  const stats = await api('/admin/stats', { headers: { Authorization: `Bearer ${admin.token}` } });
  assert.equal(stats.status, 200);
  assert.ok(stats.body.counts.courses > 1000);
  const queue = await api('/moderation/queue', { headers: { Authorization: `Bearer ${admin.token}` } });
  assert.equal(queue.status, 200);
  assert.ok(Array.isArray(queue.body.queue));
});

test('follows are idempotent and can be removed', async () => {
  const student = await makeUser('student');
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${student.token}` };
  const first = await api('/follows', { method: 'POST', headers, body: JSON.stringify({ entityType: 'provider', providerSlug: 'coursera' }) });
  assert.equal(first.status, 201);
  const second = await api('/follows', { method: 'POST', headers, body: JSON.stringify({ entityType: 'provider', providerSlug: 'coursera' }) });
  assert.equal(second.status, 201);
  assert.equal(first.body.follow.id, second.body.follow.id);

  const list = await api('/follows', { headers });
  assert.equal(list.body.count, 1);
  const removed = await api(`/follows/${first.body.follow.id}`, { method: 'DELETE', headers });
  assert.equal(removed.status, 200);
});

test('saves and saved searches (MySQL row + MongoDB payload)', async () => {
  const student = await makeUser('student');
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${student.token}` };
  const course = await api('/courses?limit=1');
  const courseId = course.body.courses[0].id;

  const saved = await api('/saves', { method: 'POST', headers, body: JSON.stringify({ itemType: 'course', id: courseId }) });
  assert.equal(saved.status, 201);
  const list = await api('/saves', { headers });
  assert.equal(list.body.count, 1);
  assert.equal(list.body.saved[0].course_external, courseId);

  const search = await api('/saved-searches', {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: 'AI in Egypt', q: 'python', filters: { track: 'ai-deeplearning' }, resultCount: 26 }),
  });
  assert.equal(search.status, 201);
  const searches = await api('/saved-searches', { headers });
  assert.equal(searches.body.count, 1);
  assert.equal(searches.body.savedSearches[0].name, 'AI in Egypt');
});

test('messages: thread, reply, MongoDB mirror and read receipt', async () => {
  const student = await makeUser('student');
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${student.token}` };
  const thread = await api('/threads', {
    method: 'POST',
    headers,
    body: JSON.stringify({ subject: 'API test thread', category: 'student_admin', message: 'Hello admin' }),
  });
  assert.equal(thread.status, 201);
  assert.equal(thread.body.thread.routed_to, 'admin');
  const threadId = thread.body.thread.id;

  const reply = await api('/messages', { method: 'POST', headers, body: JSON.stringify({ threadId, text: 'Second message' }) });
  assert.equal(reply.status, 201);

  const read = await api(`/threads/${threadId}`, { headers });
  assert.equal(read.status, 200);
  assert.equal(read.body.messages.length, 2);
  assert.equal(read.body.document.messageCount, 2);
  assert.equal(read.body.document.messages[1].body, 'Second message');

  const receipt = await api(`/threads/${threadId}/read`, { method: 'POST', headers });
  assert.equal(receipt.status, 200);
});

test('reports create a moderation item, and a decision changes catalogue visibility', async () => {
  const admin = await makeUser('admin');
  const adminHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` };
  const course = await api('/courses?limit=1');
  const courseId = course.body.courses[0].id;
  const before = course.body.total;

  const report = await api('/reports', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ entityType: 'course', entityId: courseId, reason: 'fraud', details: 'test report' }),
  });
  assert.equal(report.status, 201);
  const queueId = report.body.moderationItemId;

  const decision = await api(`/moderation/${queueId}/decision`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ state: 'done', action: 'hide', notes: 'test' }),
  });
  assert.equal(decision.status, 200);
  assert.equal(decision.body.applied[0].visibility, 'hidden');

  const hidden = await api(`/courses/${courseId}`);
  assert.equal(hidden.status, 404);
  const during = await api('/courses?limit=1');
  assert.equal(during.body.total, before - 1);

  const restore = await api(`/moderation/${queueId}/decision`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ state: 'done', action: 'restore' }),
  });
  assert.equal(restore.status, 200);
  const after = await api('/courses?limit=1');
  assert.equal(after.body.total, before);
});

test('data mirrors are rebuilt from the databases', async () => {
  const providers = await api('/data/providers.json');
  assert.equal(providers.status, 200);
  assert.ok(Array.isArray(providers.body) && providers.body.length > 5000);

  const courses = await api('/data/courses-catalog.json');
  assert.ok(Array.isArray(courses.body) && courses.body.length > 1000);

  const jobs = await api('/data/jobs-live.json');
  assert.equal(jobs.status, 200);
  assert.ok(jobs.body.meta.total > 0);

  const arabic = await api('/data/courses-arabic.json');
  assert.ok(Array.isArray(arabic.body) && arabic.body.length > 1000);
});

test('unknown API route returns JSON 404', async () => {
  const { status, body } = await api('/nope');
  assert.equal(status, 404);
  assert.match(body.error, /No route/);
});

test('sync: reconciliation reports the seeded catalogue as already in step', async () => {
  const admin = await makeUser('admin');
  const headers = { Authorization: `Bearer ${admin.token}` };

  const run = await api('/admin/sync', { method: 'POST', headers });
  assert.equal(run.status, 200);
  assert.equal(run.body.added, 0, 'a freshly seeded catalogue has nothing new to add');
  assert.equal(run.body.staled, 0, 'no seeded row may be marked stale');
  assert.deepEqual(run.body.errors, []);
  assert.ok(run.body.unchanged > 2500, `expected the whole catalogue to match, got ${run.body.unchanged}`);
  assert.equal(run.body.sources.length, 3);

  const latest = await api('/admin/sync/latest', { headers });
  assert.equal(latest.status, 200);
  assert.ok(latest.body.lastRun, 'a run was just written to MongoDB');
  assert.ok(latest.body.lastRun.finishedAt);
  assert.equal(typeof latest.body.newSinceLastSync.courses, 'number');
  assert.equal(latest.body.staleNow.courses, 0);
  assert.deepEqual(latest.body.failedSources, []);

  const anon = await api('/admin/sync/latest');
  assert.equal(anon.status, 401);
});
