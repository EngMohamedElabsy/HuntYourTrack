'use strict';
/*
 * A deleted account stays deleted.
 *
 * The delete control is permanent: the row leaves the database, and so does what belonged to it.
 * Two things still have to hold, and they are what this file guards:
 *
 *   1. Nothing can bring the account back. A stale row on another operator's screen, a second
 *      press of delete, a status change, a role change, a scope change - every one of them finds
 *      no account and says so, instead of writing to a row the console no longer lists.
 *   2. The account really is gone: it cannot sign in, it is not a row in the account list, and a
 *      tombstone query does not find it either. That last assertion is the difference between a
 *      delete and a flag, and it is the one this file exists to make.
 *
 * (Until this change the delete was a soft one: the row stayed as a 'deleted' tombstone and could
 * not be revived. The revive path was the original defect - "activate" on a stale row set the
 * tombstone back to active and the account's password worked again - so both the revive guard and
 * the row's disappearance are checked here.)
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const os = require('node:os');

test('a removed account cannot be brought back from a stale row', async () => {
  const stateFile = path.join(os.tmpdir(), `hyt-admin-lifecycle-${process.pid}-${Date.now()}.json`);
  process.env.DATABASE_MODE = 'lite';
  process.env.LITE_STATE_FILE = stateFile;
  process.env.SEED_DEMO_ADMIN = 'true';
  process.env.LITE_ADMIN_PASSWORD = 'AdminLocal2026!';

  const { createApp } = require('../../backend/app');
  const server = createApp({ mode: 'lite' }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';

  const call = async (method, route, token, body) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await fetch(base + route, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { json = null; }
    return { status: res.status, json, text };
  };
  const login = async (email, password) => {
    const res = await call('POST', '/auth/login', null, { email, password });
    return { status: res.status, token: res.json && res.json.token, user: res.json && res.json.user };
  };

  try {
    const admin = await login('youssef.kamal@example.com', 'AdminLocal2026!');
    assert.ok(admin.token, 'the seeded administrator can sign in');

    const email = 'lifecycle.target@huntyourtrack.local';
    const password = 'LifecycleLocal2026!';
    const made = await call('POST', '/auth/admin/provision', admin.token, { name: 'Lifecycle Target', email, password, scopes: ['manage_users'] });
    assert.strictEqual(made.status, 201, 'a second administrator exists to be removed');
    const target = await login(email, password);
    assert.strictEqual(target.status, 200, 'it can sign in before it is removed');
    const id = target.user.id;

    const removed = await call('DELETE', '/admin/users/' + id, admin.token);
    assert.strictEqual(removed.status, 200, 'the first delete removes the account');
    assert.strictEqual(removed.json.mode, 'purged', 'the delete is permanent, not a flag');
    assert.strictEqual(removed.json.removed.accounts, 1, 'one account row was deleted');

    const signedIn = await login(email, password);
    assert.notStrictEqual(signedIn.status, 200, 'a removed account cannot sign in');

    /* Nothing can revive it: every write aimed at the old id finds no account at all, which is a
       stronger answer than the tombstone's 409 and is the one a permanent delete owes. */
    for (const [method, route, body] of [
      ['PATCH', '/admin/users/' + id + '/status', { status: 'active' }],
      ['PATCH', '/admin/users/' + id + '/role', { role: 'admin' }],
      ['PATCH', '/admin/users/' + id + '/scopes', { scopes: ['manage_users', 'manage_settings'] }],
      ['DELETE', '/admin/users/' + id, null],
    ]) {
      const res = await call(method, route, admin.token, body);
      assert.strictEqual(res.status, 404, `${method} ${route} on a deleted account answers 404, got ${res.status}`);
      assert.match(String(res.json && res.json.error), /not found|has been removed/i, `${method} ${route} says the account is gone`);
    }

    const again = await login(email, password);
    assert.notStrictEqual(again.status, 200, 'the removed account still cannot sign in after those attempts');

    const live = await call('GET', '/admin/users', admin.token);
    assert.ok(!(live.json.users || []).some((u) => u.email === email), 'the removed account is not a row in the working list');

    /* The row is gone from the store itself, not only from the list the console reads. */
    const store = JSON.parse(require('node:fs').readFileSync(stateFile, 'utf8'));
    assert.ok(!store.users.some((u) => u.email === email), 'the account row is gone from the store');
    const tombstones = await call('GET', '/admin/users?status=deleted', admin.token);
    assert.ok(!(tombstones.json.users || []).some((u) => u.email === email), 'and there is no tombstone to find');

    /* The account it had signed in with lost its session with the row. */
    const stale = await call('GET', '/auth/me', target.token);
    assert.notStrictEqual(stale.status, 200, 'a token issued to a deleted account no longer answers');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try { require('node:fs').unlinkSync(stateFile); } catch (e) { /* nothing to clean */ }
  }
});

/* A row left behind by the OLD soft delete is still a tombstone, and every write to it is refused
   rather than writing to an account the console no longer lists. A database that ran the earlier
   version still holds these rows, so the guard has to stay. */
test('a tombstone left by the old soft delete refuses every write', async () => {
  const fs = require('node:fs');
  /* One process, one lite state: the file path was resolved when env was first required, so the
     tombstone is put into the state the server is already holding rather than into a new file. */
  const { loadState, saveState } = require('../../backend/lite/state');
  const stateFile = require('../../backend/config/env').liteStateFile;
  process.env.DATABASE_MODE = 'lite';
  process.env.SEED_DEMO_ADMIN = 'true';
  process.env.LITE_ADMIN_PASSWORD = 'AdminLocal2026!';

  const state = loadState();
  const tombstoneId = 900001;
  state.users = state.users.filter((u) => u.id !== tombstoneId);
  state.users.push({
    id: tombstoneId, uuid: 'tombstone-1', email: 'gone@huntyourtrack.local', full_name: 'Gone Account',
    password_hash: 'x', role: 'admin', status: 'deleted', scopes: ['manage_users'],
    created_at: '2026-01-01T00:00:00.000Z',
  });
  saveState();

  const { createApp } = require('../../backend/app');
  const server = createApp({ mode: 'lite' }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  const call = async (method, route, token, body) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await fetch(base + route, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { json = null; }
    return { status: res.status, json };
  };
  try {
    const login = await call('POST', '/auth/login', null, { email: 'youssef.kamal@example.com', password: 'AdminLocal2026!' });
    const token = login.json && login.json.token;
    assert.ok(token, 'the seeded administrator can sign in');
    for (const [method, route, body] of [
      ['PATCH', '/admin/users/tombstone-1/status', { status: 'active' }],
      ['PATCH', '/admin/users/tombstone-1/role', { role: 'student' }],
      ['PATCH', '/admin/users/tombstone-1/scopes', { scopes: [] }],
      ['DELETE', '/admin/users/tombstone-1', null],
    ]) {
      const res = await call(method, route, token, body);
      assert.strictEqual(res.status, 409, `${method} ${route} on a tombstone answers 409, got ${res.status}`);
      assert.match(String(res.json && res.json.error), /has been removed/, `${method} ${route} says the account is gone`);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try { fs.unlinkSync(stateFile); } catch (e) { /* nothing to clean */ }
  }
});

/*
 * The same hole in the full-mode router cannot be executed here (no MySQL), so it is held
 * statically: every account route there reads the row's status and refuses a tombstone. If
 * someone adds a route that writes to an account without that check, this fails.
 */
test('the full-mode account routes refuse a removed account too', () => {
  const fs = require('node:fs');
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'backend/routes/admin.api.routes.js'), 'utf8');
  const bodies = src.split(/^router\./m).slice(1).filter((chunk) => /^\s*(patch|delete)\('\/admin\/users\/:id/.test(chunk));
  assert.ok(bodies.length >= 4, 'the full-mode router still declares its account routes');
  for (const body of bodies) {
    const head = body.split('\n')[0].trim().slice(0, 60);
    assert.match(body, /has been removed/, `${head} refuses a removed account`);
  }
});
