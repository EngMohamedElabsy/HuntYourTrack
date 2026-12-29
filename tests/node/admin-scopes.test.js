'use strict';
/*
 * The console's permission names live in one place (backend/lib/admin-scopes.js).
 *
 * They used to be copied into both route layers and, separately, into the two seeders, and the
 * seeders' copy drifted to 'moderation', 'catalogue' and 'users' - three names no check ever
 * read. A freshly seeded administrator therefore held no permission the console accepted and
 * every gated section answered "you do not have access" while the API behind it answered 200.
 * These tests hold the vocabulary to one definition and to the keys the console itself offers.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const { ADMIN_SCOPES } = require('../../backend/lib/admin-scopes');

test('the console keys and the server vocabulary are the same seven names', () => {
  const perms = read('frontend/js/admin-perms.js');
  const keys = [...perms.matchAll(/\{\s*key:\s*'([a-z_]+)'/g)].map((m) => m[1]).sort();
  assert.deepStrictEqual(keys, ADMIN_SCOPES.slice().sort());
});

test('the vocabulary is declared once and the route layers import it', () => {
  const declarers = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = path.join(dir, entry.name);
      if (entry.isDirectory()) { if (entry.name !== 'node_modules') walk(rel); continue; }
      if (!entry.name.endsWith('.js')) continue;
      if (/^\s*const ADMIN_SCOPES = /m.test(read(rel))) declarers.push(rel);
    }
  };
  walk('backend');
  assert.deepStrictEqual(declarers.map((p) => p.replace(/\\/g, '/')), ['backend/lib/admin-scopes.js']);
  for (const rel of ['backend/routes/auth.api.routes.js', 'backend/routes/admin.api.routes.js', 'backend/lite/routes.js']) {
    assert.match(read(rel), /const \{ ADMIN_SCOPES \} = require\('\.\.\/lib\/admin-scopes'\)/, `${rel} imports the vocabulary`);
  }
});

test('both seeders grant the console vocabulary, and only to an administrator', () => {
  for (const rel of ['backend/seed/seed.js', 'backend/seed/create-admin.js']) {
    const src = read(rel);
    assert.match(src, /require\('\.\.\/lib\/admin-scopes'\)/, `${rel} imports the vocabulary`);
    assert.match(src, /for \(const scope of ADMIN_SCOPES\)/, `${rel} grants ADMIN_SCOPES`);
    assert.doesNotMatch(src, /'moderation', 'catalogue', 'users'/, `${rel} no longer grants names the console cannot check`);
  }
  const seed = read('backend/seed/seed.js');
  const grant = seed.indexOf('for (const scope of ADMIN_SCOPES)');
  const guard = seed.indexOf("if (account.role === 'admin')");
  assert.ok(guard !== -1 && grant > guard, 'the grant sits inside the admin-only branch');
});

/*
 * The API enforces which administrator, not only whether one.
 *
 * The console hides every section whose scope an account does not hold (SECTION_PERM in
 * frontend/js/admin-perms.js). The routes behind those sections only asked "is this an
 * administrator", so a token minted for an account holding nothing but View numbers could
 * read the account list, change a role, suspend or delete an account and provision a new
 * administrator: hidden in the interface, 200 from the API. These assertions are the guard
 * that cannot silently disappear, because they boot the lite app and send the requests.
 */
test('a scoped administrator is refused on a route whose scope it does not hold', async () => {
  const os = require('node:os');
  const fs = require('node:fs');
  const stateFile = path.join(os.tmpdir(), `hyt-admin-scope-${process.pid}-${Date.now()}.json`);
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

    const made = await call('POST', '/auth/admin/provision', admin.token, {
      name: 'Scoped Guard', email: 'scoped.guard@huntyourtrack.local', password: 'ScopedLocal2026!', scopes: ['view_numbers'],
    });
    assert.strictEqual(made.status, 201, 'the administrator holding manage_users can provision');
    const scoped = await login('scoped.guard@huntyourtrack.local', 'ScopedLocal2026!');
    assert.ok(scoped.token, 'the scoped administrator can sign in');
    assert.deepStrictEqual(scoped.user.scopes, ['view_numbers'], 'it holds exactly one scope');

    const target = scoped.user.id;
    const refused = [
      ['GET', '/admin/users', null],
      ['PATCH', '/admin/users/' + target + '/role', { role: 'student' }],
      ['PATCH', '/admin/users/' + target + '/status', { status: 'suspended' }],
      ['PATCH', '/admin/users/' + target + '/scopes', { scopes: ['manage_users'] }],
      ['DELETE', '/admin/users/' + target, null],
      ['POST', '/auth/admin/provision', { name: 'X', email: 'x.guard@huntyourtrack.local', password: 'Xlocal2026!', scopes: ['manage_users'] }],
      ['GET', '/admin/reports', null],
      ['PATCH', '/reports/46', { status: 'dismissed' }],
      ['GET', '/approvals', null],
      ['PATCH', '/approvals/1', { decision: 'approved' }],
      ['POST', '/admin/notifications', { title: 't', body: 'b', recipient: 'all' }],
      ['GET', '/admin/sync/latest', null],
      ['POST', '/admin/sync', {}],
      ['GET', '/admin/sync/status', null],
      ['PATCH', '/providers/1/status', { status: 'paused' }],
      ['DELETE', '/providers/1', null],
      ['GET', '/auth/dev-mailbox', null],
    ];
    for (const [method, route, body] of refused) {
      const res = await call(method, route, scoped.token, body);
      assert.strictEqual(res.status, 403, `${method} ${route} answers 403 to a View numbers administrator, got ${res.status}`);
      /* The refusal names what the seat cannot do in words a person can act on, and points at the
       administrator who can grant it. The internal scope names are no longer published in the
       message: they told the reader nothing they could do next. */
      assert.match(String(res.json && res.json.error), /administrator seat does not include/, `${method} ${route} says what the seat cannot do`);
      assert.match(String(res.json && res.json.error), /primary administrator can add it/, `${method} ${route} says who can grant it`);
    }

    const allowed = await call('GET', '/admin/users', admin.token);
    assert.strictEqual(allowed.status, 200, 'the administrator holding manage_users still reads the list');

    /* The one route this account does hold: the figures are view_numbers, so it still reads them.
       Without this the test above would pass just as well against a guard that refused everything. */
    const figures = await call('GET', '/admin/stats', scoped.token);
    assert.strictEqual(figures.status, 200, 'the View numbers administrator still reads the figures');

    const registered = await call('POST', '/auth/register', null, {
      name: 'Guard Student', email: 'guard.student@huntyourtrack.local', password: 'StudentLocal2026!',
    });
    assert.ok(registered.status === 201 || registered.status === 409, 'a student account exists to test with');
    const student = await login('guard.student@huntyourtrack.local', 'StudentLocal2026!');
    assert.ok(student.token, 'the student can sign in');
    const asStudent = await call('GET', '/admin/users', student.token);
    assert.strictEqual(asStudent.status, 403, 'a student is refused with 403, not treated as signed out');

    const anonymous = await call('GET', '/admin/users', null);
    assert.strictEqual(anonymous.status, 401, 'no token at all is 401');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(stateFile, { force: true });
  }
});

test('every admin route names the scope it belongs to', () => {
  /* The guard this keeps: a new admin route added without a scope is a route the console hides
     and the API answers. This reads the route lines in both layers, so it holds in full mode too,
     where there is no database in CI to send a request against. */
  for (const rel of ['backend/lite/routes.js', 'backend/routes/admin.api.routes.js']) {
    const src = read(rel);
    const adminLines = src.split('\n').filter((line) => /^router\.(get|post|patch|put|delete)\(/.test(line)
      && /adminOnly|adminScope/.test(line));
    assert.ok(adminLines.length >= 10, `${rel} still declares its admin routes`);
    for (const line of adminLines) {
      assert.match(line, /adminScope\('/, `${rel}: ${line.trim().slice(0, 80)} names a scope`);
    }
  }
});

/*
 * An administrator holding no scopes at all is refused, not trusted.
 *
 * The console closes every section for such an account (SECTION_PERM matches nothing), so the API
 * has to agree. The old rule in backend/middleware/auth.js did the opposite: it only checked a
 * scope when the account held any (`if (req.user.scopes.length && !includes)`), so an empty list
 * passed every gate. This is the same hole from the other side, and it is the one an account
 * created with no permission boxes ticked would walk through.
 */
test('an administrator holding no scopes is refused everywhere', async () => {
  const os = require('node:os');
  const fs = require('node:fs');
  const stateFile = path.join(os.tmpdir(), `hyt-admin-noscope-${process.pid}-${Date.now()}.json`);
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
    return { status: res.status, json };
  };
  try {
    const admin = await call('POST', '/auth/login', null, { email: 'youssef.kamal@example.com', password: 'AdminLocal2026!' });
    const token = admin.json && admin.json.token;
    assert.ok(token, 'the seeded administrator can sign in');
    const made = await call('POST', '/auth/admin/provision', token, {
      name: 'No Scopes', email: 'no.scopes@huntyourtrack.local', password: 'NoScopes2026!', scopes: [],
    });
    assert.strictEqual(made.status, 201, 'an administrator can be created with no permission boxes ticked');
    const nobody = await call('POST', '/auth/login', null, { email: 'no.scopes@huntyourtrack.local', password: 'NoScopes2026!' });
    assert.ok(nobody.json && nobody.json.token, 'it can sign in');
    assert.deepStrictEqual(nobody.json.user.scopes, [], 'it holds nothing');
    for (const [method, route] of [['GET', '/admin/users'], ['GET', '/admin/stats'], ['GET', '/admin/reports'], ['POST', '/admin/sync']]) {
      const res = await call(method, route, nobody.json.token, method === 'GET' ? undefined : {});
      assert.strictEqual(res.status, 403, `${method} ${route} answers 403 to an administrator holding no scopes, got ${res.status}`);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try { fs.unlinkSync(stateFile); } catch (e) { /* nothing to clean */ }
  }
});
