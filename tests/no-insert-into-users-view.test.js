'use strict';
/**
 * Nothing inserts into `users`, because `users` is a view.
 *
 * 016_accounts.sql renamed the old table to users_legacy, dropped it, and left a view behind that
 * projects accounts for the legacy endpoints: it exposes no username, computes role_id, and
 * carries a WHERE clause. An insert into it cannot name the handle the accounts table requires,
 * and the row would not land in a table anyway.
 *
 * The controller that did it was reached only through paths the newer API answers first, so the
 * insert never ran in production - which is exactly why it survived: no test, no error, no page.
 * This is the test.
 *
 *   node --test tests/no-insert-into-users-view.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const BACKEND = path.join(ROOT, 'backend');

function backendFiles(dir = BACKEND, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) backendFiles(full, out);
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

function codeOf(file) {
  return fs.readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

test('no statement inserts into the users view', () => {
  const offenders = [];
  for (const file of backendFiles()) {
    const code = codeOf(file);
    const insert = /INSERT\s+(?:IGNORE\s+)?INTO\s+`?users`?\b/gi;
    let match;
    while ((match = insert.exec(code)) !== null) {
      offenders.push(`${path.relative(ROOT, file)}:${code.slice(0, match.index).split('\n').length}`);
    }
  }
  assert.deepEqual(offenders, [], 'users is a view over accounts; write the row into accounts');
});

test('every insert into accounts names the handle, which has no default', () => {
  const offenders = [];
  for (const file of backendFiles()) {
    const code = codeOf(file);
    const insert = /INSERT\s+(?:IGNORE\s+)?INTO\s+`?accounts`?\s*\(([^)]*)\)/gi;
    let match;
    while ((match = insert.exec(code)) !== null) {
      if (!/\busername\b/i.test(match[1])) {
        offenders.push(`${path.relative(ROOT, file)}:${code.slice(0, match.index).split('\n').length}`);
      }
    }
  }
  assert.deepEqual(offenders, [], 'accounts.username is NOT NULL with no default');
});
