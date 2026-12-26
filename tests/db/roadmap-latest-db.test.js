'use strict';
/**
 * The roadmap's "which track was I last on" answer, against real MySQL.
 *
 *   GET /api/v1/roadmap          -> the track saved most recently, named in the body
 *   GET /api/v1/roadmap?track=x  -> unchanged
 *
 * Two tracks are written with a gap between them, so the assertion is about ORDER and not
 * about a row: a query with no ORDER BY returns whichever row the engine feels like, and a
 * test that saves one track and reads one track passes on that query. Runs behind
 * tests/run-api-if-databases.js, which skips it when MySQL is not up.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const mongo = require('../../backend/db/mongo');
const { pool, queryAll } = require('../../backend/db/mysql');
const { createApp } = require('../../backend/app');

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
  const email = `roadmap-latest-${crypto.randomBytes(4).toString('hex')}@huntyourtrack.test`;
  const res = await api('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Latest Track', email, password: 'TestPass123!' }),
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const row = await queryAll('SELECT id FROM app_users WHERE email = ?', [email]);
  assert.equal(row.length, 1, 'the account is a row in app_users');
  createdUsers.push({ id: row[0].id });
  return { token: res.body.token, id: row[0].id };
}

test.before(async () => {
  await mongo.connect();
  const app = createApp();
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

test.after(async () => {
  for (const { id } of createdUsers) {
    await queryAll('DELETE FROM user_roadmaps WHERE user_id = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM app_sessions WHERE user_id = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM app_users WHERE id = ?', [id]).catch(() => {});
  }
  await new Promise((resolve) => server.close(resolve));
  await mongo.close();
  await pool.end();
});

test('an account with nothing saved gets empty, not an empty-looking plan', async () => {
  const user = await register();
  const none = await api('/roadmap', { headers: authHeaders(user) });
  assert.equal(none.status, 200, JSON.stringify(none.body));
  assert.equal(none.body.success, true);
  assert.equal(none.body.empty, true);
  assert.strictEqual(none.body.track, null);
  assert.strictEqual(none.body.roadmap, null);
});

test('GET without a track names the newest of two saved tracks', async () => {
  const user = await register();
  const older = { ids: ['a'], pos: {}, updatedAt: 1 };
  const newer = { ids: ['b', 'c'], pos: {}, updatedAt: 2 };

  const first = await api('/roadmap', {
    method: 'PUT', headers: authHeaders(user), body: JSON.stringify({ track: 'web', roadmap: older }),
  });
  assert.equal(first.status, 200, JSON.stringify(first.body));
  /* a full second, because updated_at is DATETIME with no fractional seconds: a 25 ms gap would
     pass on the tie-break while looking like it tested the clock. This test proves the answer is
     total and deterministic, not that the newest wins by clock. */
  await new Promise((resolve) => setTimeout(resolve, 1100));
  const second = await api('/roadmap', {
    method: 'PUT', headers: authHeaders(user), body: JSON.stringify({ track: 'cybersecurity', roadmap: newer }),
  });
  assert.equal(second.status, 200, JSON.stringify(second.body));

  const latest = await api('/roadmap', { headers: authHeaders(user) });
  assert.equal(latest.status, 200, JSON.stringify(latest.body));
  assert.equal(latest.body.empty, false);
  assert.equal(latest.body.track, 'cybersecurity', 'the second save is the one answered');
  assert.deepEqual(latest.body.roadmap.ids, ['b', 'c']);

  /* the per-track answer is unchanged */
  const web = await api('/roadmap?track=web', { headers: authHeaders(user) });
  assert.equal(web.status, 200, JSON.stringify(web.body));
  assert.deepEqual(web.body.roadmap.ids, ['a']);

  /* an absent track means latest; an empty one is still a 400 */
  const blank = await api('/roadmap?track=', { headers: authHeaders(user) });
  assert.equal(blank.status, 400, JSON.stringify(blank.body));
});

/* A folder is a label on the roadmap row (database/sql/student/071_roadmap_folders.sql), and every
   read the page makes has to carry it: the list, the create, the move, and the single project the
   page opens by id. The single read was the one that did not, in both mirrors, so a page that
   opened a project could not say which folder it was in. */
test('a folder is written, moved in and out, and read back by every route', async () => {
  const user = await register();
  const headers = authHeaders(user);

  const created = await api('/roadmap/projects', {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: 'Spring plan', track: 'data-ai', folder: 'Interview prep', roadmap: { ids: [], track: 'data-ai' } }),
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const projectId = String(created.body.project.projectId);
  assert.equal(created.body.project.folder, 'Interview prep', 'the create answers the folder it wrote');

  const row = await queryAll('SELECT folder FROM user_roadmaps WHERE id = ?', [projectId]);
  assert.equal(row[0].folder, 'Interview prep', 'the column holds it');

  const list = await api('/roadmaps', { headers });
  assert.equal(list.status, 200, JSON.stringify(list.body));
  const listed = (list.body.roadmaps || []).find((r) => r.projectId === projectId);
  assert.ok(listed, 'the project is in the list');
  assert.equal(listed.folder, 'Interview prep');

  const single = await api('/roadmap/projects/' + projectId, { headers });
  assert.equal(single.status, 200, JSON.stringify(single.body));
  assert.equal(single.body.project.folder, 'Interview prep', 'the project the page opens names its folder');

  const out = await api('/roadmap/projects/' + projectId, { method: 'PATCH', headers, body: JSON.stringify({ folder: '' }) });
  assert.equal(out.status, 200, JSON.stringify(out.body));
  assert.equal(out.body.project.folder, '', 'an empty label means out of the folder');
  assert.equal((await api('/roadmap/projects/' + projectId, { headers })).body.project.folder, '');

  const back = await api('/roadmap/projects/' + projectId, { method: 'PATCH', headers, body: JSON.stringify({ folder: 'Later' }) });
  assert.equal(back.status, 200, JSON.stringify(back.body));
  assert.equal(back.body.project.folder, 'Later');
  assert.equal((await api('/roadmap/projects/' + projectId, { headers })).body.project.folder, 'Later');
  const moved = await queryAll('SELECT folder FROM user_roadmaps WHERE id = ?', [projectId]);
  assert.equal(moved[0].folder, 'Later');
});
