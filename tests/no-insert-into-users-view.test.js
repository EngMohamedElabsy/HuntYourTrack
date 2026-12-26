'use strict';
/*
 * Nothing writes to `users`, because `users` is a view.
 *
 * 016_accounts.sql renamed the old table to users_legacy, folded it into `accounts`, and left
 * `users` as a read view over accounts: it exposes no username, computes role_id from the role the
 * account holds, and carries `WHERE legacy_id IS NOT NULL`. MySQL will not insert through it - it
 * answers `Unknown column 'username'` - so an INSERT INTO users is a statement that can only fail.
 *
 * It failed invisibly for months: the two callers of the legacy create path sit behind routes the
 * newer API answers first, so nothing produced a page or an error. The same controller is still the
 * only answer for PATCH /api/v1/auth/profile, so the file is live code, not a relic.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', '.git', 'test-results', 'playwright-report'].includes(entry.name)) continue;
      walk(full, out);
    } else if (entry.name.endsWith('.js')) {
      out.push(full);
    }
  }
  return out;
}

const sources = walk(path.join(ROOT, 'backend')).concat(walk(path.join(ROOT, 'scripts')));

test('no code inserts into the users view', () => {
  const offenders = [];
  for (const file of sources) {
    const text = fs.readFileSync(file, 'utf8');
    // the statement may be written across lines, so the table name is matched after the keyword
    const re = /INSERT\s+INTO\s+`?users`?\b/gi;
    if (re.test(text)) offenders.push(path.relative(ROOT, file));
  }
  assert.deepEqual(offenders, [], 'these files insert into the users view: ' + offenders.join(', '));
});

test('users is a view over accounts, which is why the insert above cannot work', () => {
  const schema = fs.readFileSync(path.join(ROOT, 'database/mysql/core/016_accounts.sql'), 'utf8');
  assert.match(schema, /CREATE VIEW users AS/, 'users is a view');
  assert.match(schema, /RENAME TABLE app_users TO accounts/, 'accounts is the one table');
  const view = schema.slice(schema.indexOf('CREATE VIEW users AS'));
  assert.match(view.slice(0, 400), /WHERE legacy_id IS NOT NULL/, 'the view only shows accounts carrying a legacy id');
});

/* accounts.username is NOT NULL with a unique index and no default, so an insert that forgets it
   fails at the column rather than writing an account nobody can name. Every insert into accounts
   has to name it, including the legacy create path this test was written for. */
test('every insert into accounts names the username', () => {
  const offenders = [];
  for (const file of sources) {
    const text = fs.readFileSync(file, 'utf8');
    const re = /INSERT\s+INTO\s+(?:`?accounts`?|`?app_users`?)\s*\(([^)]*)\)/gi;
    let match;
    while ((match = re.exec(text)) !== null) {
      if (!/username/i.test(match[1])) offenders.push(path.relative(ROOT, file) + ': ' + match[1].replace(/\s+/g, ' ').slice(0, 80));
    }
  }
  assert.deepEqual(offenders, [], 'these inserts leave the username out: ' + offenders.join(' | '));
});

/* The legacy create path specifically: it writes to accounts, keeps the id it hands back as
   legacy_id so the users view it reads through still resolves the row, and says which stack made
   it. */
test('the legacy create path writes an account that the users view can still read', () => {
  const controller = fs.readFileSync(path.join(ROOT, 'backend/controllers/auth.controller.js'), 'utf8');
  const start = controller.indexOf('async function dbCreateUser');
  assert.ok(start > -1, 'dbCreateUser is still there');
  const body = controller.slice(start, controller.indexOf('const user = {', start));
  assert.match(body, /INSERT INTO accounts/, 'it inserts into the accounts table');
  assert.match(body, /legacy_id/, 'it carries the id the users view resolves by');
  assert.match(body, /origin\)\s*\n?\s*VALUES|'legacy'/, 'it records which stack created the row');
  assert.doesNotMatch(body, /INSERT INTO users/, 'and never into the view');
});
