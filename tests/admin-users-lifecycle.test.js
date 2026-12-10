'use strict';
/*
 * A removed account stays removed.
 *
 * The delete control is a soft delete: the row survives so the reports and applications it owns
 * keep pointing at a real account. The account list is what an administrator works from, and a
 * second operator can remove a row while that list is open on someone else's screen. Pressing
 * "activate" on that stale row used to set the tombstone back to active, which cleared the
 * deletion, left the account's password working, and brought a removed administrator back into
 * the console with the scopes it had before. These assertions are the guard on that path.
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

  const { createApp } = require('../backend/app');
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
    const admin = await login('admin@huntyourtrack.local', 'AdminLocal2026!');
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
    assert.strictEqual(removed.json.status, 'deleted', 'the row is a tombstone');

    const signedIn = await login(email, password);
    assert.notStrictEqual(signedIn.status, 200, 'a removed account cannot sign in');

    for (const [method, route, body] of [
      ['PATCH', '/admin/users/' + id + '/status', { status: 'active' }],
      ['PATCH', '/admin/users/' + id + '/role', { role: 'admin' }],
      ['PATCH', '/admin/users/' + id + '/scopes', { scopes: ['manage_users', 'manage_settings'] }],
    ]) {
      const res = await call(method, route, admin.token, body);
      assert.strictEqual(res.status, 409, `${method} ${route} on a removed account answers 409, got ${res.status}`);
      assert.match(String(res.json && res.json.error), /has been removed/, `${method} ${route} says the account is gone`);
    }

    const second = await call('DELETE', '/admin/users/' + id, admin.token);
    assert.strictEqual(second.status, 409, 'pressing delete twice says the account is already removed');

    const again = await login(email, password);
    assert.notStrictEqual(again.status, 200, 'the removed account still cannot sign in after those attempts');

    const live = await call('GET', '/admin/users', admin.token);
    assert.ok(!(live.json.users || []).some((u) => u.email === email), 'the removed account is not a row in the working list');

    const tombstones = await call('GET', '/admin/users?status=deleted', admin.token);
    const row = (tombstones.json.users || []).find((u) => u.email === email);
    assert.ok(row, 'the tombstone is still on record');
    assert.strictEqual(row.status, 'deleted', 'the tombstone is still deleted');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try { require('node:fs').unlinkSync(stateFile); } catch (e) { /* nothing to clean */ }
  }
});

/*
 * The same hole in the full-mode router cannot be executed here (no MySQL), so it is held
 * statically: every account route there reads the row's status and refuses a tombstone. If
 * someone adds a route that writes to an account without that check, this fails.
 */
test('the full-mode account routes refuse a removed account too', () => {
  const fs = require('node:fs');
  const src = fs.readFileSync(path.join(__dirname, '..', 'backend/routes/admin.api.routes.js'), 'utf8');
  const bodies = src.split(/^router\./m).slice(1).filter((chunk) => /^\s*(patch|delete)\('\/admin\/users\/:id/.test(chunk));
  assert.ok(bodies.length >= 4, 'the full-mode router still declares its account routes');
  for (const body of bodies) {
    const head = body.split('\n')[0].trim().slice(0, 60);
    assert.match(body, /has been removed/, `${head} refuses a removed account`);
  }
});
