'use strict';
/**
 * A saved photo lives in account_media and the account row carries a URL.
 *
 * This is the defect it fixes, measured: with the photo in the row, one 140 KB image took
 * GET /auth/me from 591 bytes to 191,759 (144,519 gzipped). The image is drawn by an <img>, which
 * cannot send an Authorization header, so its bytes are served from a public URL with an
 * unguessable id.
 *
 * Needs MySQL; tests/run-api-if-databases.js runs it when a database answers.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { uniqueUsername } = require('../../backend/lib/accounts');

const { createApp } = require('../../backend/app');
const mongo = require('../../backend/db/mongo');
const { pool, queryAll } = require('../../backend/db/mysql');

let server;
let base;
const created = [];

async function api(path, options = {}) {
  const response = await fetch(base + path, options);
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: response.status, body, bytes: Buffer.byteLength(text) };
}

async function makeStudent() {
  const email = `media-${crypto.randomBytes(4).toString('hex')}@huntyourtrack.test`;
  const password = 'TestPass123!';
  const hash = await bcrypt.hash(password, 4);
  const result = await queryAll(
    'INSERT INTO accounts (uuid, username, email, password_hash, full_name, role) VALUES (?, ?, ?, ?, ?, ?)',
    [crypto.randomUUID(), await uniqueUsername(email), email, hash, 'Media Student', 'student']
  );
  created.push(result.insertId);
  const login = await api('/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200, `login failed: ${JSON.stringify(login.body)}`);
  return { id: result.insertId, token: login.body.token };
}

const auth = (user) => ({ Authorization: `Bearer ${user.token}` });
const png = (bytes) => 'data:image/png;base64,' + crypto.randomBytes(bytes).toString('base64');

test.before(async () => {
  await mongo.connect();
  const app = createApp();
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

test.after(async () => {
  for (const id of created) {
    await queryAll('DELETE FROM account_media WHERE account_id = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM app_sessions WHERE user_id = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM app_users WHERE id = ?', [id]).catch(() => {});
  }
  if (server.closeAllConnections) server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await mongo.close();
  await pool.end();
});

test('a saved photo is stored once and the account read carries a URL, not the image', async () => {
  const user = await makeStudent();
  const photo = png(140 * 1024);
  const saved = await api('/auth/profile', {
    method: 'PATCH', headers: { ...auth(user), 'Content-Type': 'application/json' },
    body: JSON.stringify({ avatarUrl: photo }),
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const url = saved.body.user.avatarUrl;
  assert.match(url, /^\/api\/v1\/media\/[A-Za-z0-9_-]{22}$/, `the row should hold a media URL, got ${String(url).slice(0, 40)}`);

  /* The account read is small again: this is the defect, measured. */
  const me = await api('/auth/me', { headers: auth(user) });
  assert.ok(me.bytes < 4096, `/auth/me carried ${me.bytes} bytes with a photo saved`);
  assert.equal(me.body.user.avatarUrl, url);
  assert.ok(!JSON.stringify(me.body).includes('data:image'), 'no data URL left in the account read');

  /* The bytes are served from their own URL, without a session: an <img> cannot send one. */
  const image = await fetch(base + url.replace('/api/v1', ''));
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('content-type'), 'image/png');
  assert.equal(image.headers.get('x-content-type-options'), 'nosniff');
  const bytes = Buffer.from(await image.arrayBuffer());
  assert.equal(bytes.toString('base64'), photo.split(',')[1], 'the bytes served are the bytes saved');

  const stored = await queryAll('SELECT mime, byte_size FROM account_media WHERE account_id = ?', [user.id]);
  assert.equal(stored.length, 1, 'one row per saved photo');
  assert.equal(stored[0].mime, 'image/png');
  assert.equal(Number(stored[0].byte_size), 140 * 1024);
});

test('a link stays a link, and nothing is stored for it', async () => {
  const user = await makeStudent();
  const saved = await api('/auth/profile', {
    method: 'PATCH', headers: { ...auth(user), 'Content-Type': 'application/json' },
    body: JSON.stringify({ avatarUrl: 'https://example.com/photo.png' }),
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.user.avatarUrl, 'https://example.com/photo.png');
  const stored = await queryAll('SELECT id FROM account_media WHERE account_id = ?', [user.id]);
  assert.equal(stored.length, 0);
});

test('an oversized image is still refused with a sentence', async () => {
  const user = await makeStudent();
  const saved = await api('/auth/profile', {
    method: 'PATCH', headers: { ...auth(user), 'Content-Type': 'application/json' },
    body: JSON.stringify({ avatarUrl: png(200 * 1024) }),
  });
  assert.equal(saved.status, 400);
  assert.match(String(saved.body.error), /too large to save/i);
  const stored = await queryAll('SELECT id FROM account_media WHERE account_id = ?', [user.id]);
  assert.equal(stored.length, 0, 'a refused upload stores nothing');
});

test('an unknown or malformed media id answers 404, not a server error', async () => {
  for (const id of ['aaaaaaaaaaaaaaaaaaaaaa', 'short', '..%2F..%2Fetc%2Fpasswd']) {
    const response = await fetch(`${base}/media/${id}`);
    assert.equal(response.status, 404, `${id} should not be served`);
  }
});
