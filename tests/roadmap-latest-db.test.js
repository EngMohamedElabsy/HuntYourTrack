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
const mongo = require('../backend/db/mongo');
const { pool, queryAll } = require('../backend/db/mysql');
const { createApp } = require('../backend/app');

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
