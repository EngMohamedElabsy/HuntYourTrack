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

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const { ADMIN_SCOPES } = require('../backend/lib/admin-scopes');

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
