'use strict';
/**
 * The ERD is drawn from the tables the migrations leave behind (US829).
 *
 *   node --test --test-force-exit tests/erd-generator.test.js
 *
 * docs/architecture/tools/make-erd.py is the generator, and before this test it got three things
 * wrong on the repository's own migrations, all of them silent:
 *
 *   - a column whose name began with CHECK, KEY, INDEX, UNIQUE, CONSTRAINT or PRIMARY was read as a
 *     table-level constraint and dropped, so `verification_runs.checked` and
 *     `record_verifications.checked_at` were missing from the drawing;
 *   - RENAME TABLE was ignored, so 016_accounts.sql's `RENAME TABLE app_users TO accounts` left the
 *     diagram with no `accounts` at all while the seventeen keys that named `app_users` were drawn
 *     against the view that took the name;
 *   - a table listed in two GROUPS was drawn twice.
 *
 * The first two halves of this file replay a four-file fixture through `--root` so each rule is
 * proved on a schema that holds one of each shape, rather than only on the migrations that happen to
 * exist today. The last half runs the generator and the repository's own counting script against
 * this checkout, which is what makes a green run mean the committed erd.puml is current.
 */
const test = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SCRIPT = path.join(ROOT, 'docs', 'architecture', 'tools', 'make-erd.py');
const COUNTER = path.join(ROOT, 'docs', 'architecture', 'tools', 'count-schema-objects.py');
const PYTHON = process.platform === 'win32' ? 'python' : 'python3';

function run(script, args) {
  const r = spawnSync(PYTHON, [script, ...args], { cwd: ROOT, encoding: 'utf8' });
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

/** Every entity in a .puml: its columns, in the order drawn. */
function entities(text) {
  const found = {};
  let current = null;
  for (const line of text.split('\n')) {
    const head = line.match(/^\s*entity "([^"]+)" as (\w+)/);
    if (head) { current = head[2]; found[current] = []; continue; }
    const column = line.match(/^ {4}[*+ ] (\w+) : /) || line.match(/^ {4}(\w+)$/);
    if (column && current) found[current].push(column[1]);
  }
  return found;
}

/** Every relationship drawn: child table, parent table, the column it is made of. */
function relations(text) {
  return text.split('\n')
    .map((line) => line.match(/^(\w+) \}o--\|\| (\w+) : (\w+)$/))
    .filter(Boolean)
    .map((m) => ({ child: m[1], parent: m[2], column: m[3] }));
}

function write(root, relPath, text) {
  const full = path.join(root, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, text);
}

/* The fixture: one schema with a keyword-prefixed column, a rename, a view and a drop, which is
 * every shape the generator has to follow. */
function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-erd-'));
  write(root, 'database/mysql/manifest.json', JSON.stringify({
    migrations: [
      { folder: 'core', file: '001_base.sql' },
      { folder: 'core', file: '002_accounts.sql' },
      { folder: 'core', file: '003_notes.sql' },
    ],
  }));
  write(root, 'database/mysql/core/001_base.sql', `
CREATE TABLE IF NOT EXISTS \`app_users\` (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  email       VARCHAR(255)    NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_app_users_email (email)
) ENGINE=InnoDB;

-- every column here is named after a constraint keyword, and every one is a column
CREATE TABLE IF NOT EXISTS \`record_verifications\` (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`checked\`      INT UNSIGNED    NOT NULL DEFAULT 0,
  checked_at   DATETIME        NOT NULL,
  key_id       BIGINT UNSIGNED NULL,
  index_order  INT             NULL,
  unique_code  VARCHAR(20)     NULL,
  constraint_note VARCHAR(40)  NULL,
  PRIMARY KEY (id),
  KEY ix_record_verifications_key (key_id),
  CONSTRAINT fk_record_verifications_user FOREIGN KEY (key_id) REFERENCES app_users (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS \`users\` (
  id      VARCHAR(64) NOT NULL,
  role_id INT         NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB;
`);
  write(root, 'database/mysql/core/002_accounts.sql', `
RENAME TABLE app_users TO accounts;
RENAME TABLE users TO users_legacy;
DROP TABLE users_legacy;

-- the name app_users now belongs to a view over the table the rename created
CREATE OR REPLACE VIEW app_users AS
SELECT id, email FROM accounts;

CREATE VIEW users AS
SELECT id FROM accounts WHERE email IS NOT NULL;
`);
  write(root, 'database/mysql/core/003_notes.sql', `
CREATE TABLE IF NOT EXISTS \`follows\` (
  id        BIGINT UNSIGNED NOT NULL,
  author_id BIGINT UNSIGNED NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_follows_account FOREIGN KEY (author_id) REFERENCES accounts (id)
) ENGINE=InnoDB;
`);
  return root;
}

test('a column named after a constraint keyword is a column', () => {
  const root = fixture();
  try {
    const written = run(SCRIPT, ['--root', root]);
    assert.equal(written.status, 0, written.stderr);
    const drawn = entities(fs.readFileSync(path.join(root, 'docs/architecture/erd.puml'), 'utf8'));
    for (const column of ['checked', 'checked_at', 'key_id', 'index_order', 'unique_code', 'constraint_note']) {
      assert.ok(drawn.record_verifications.includes(column),
        `record_verifications.${column} was dropped from the drawing: ${JSON.stringify(drawn.record_verifications)}`);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('RENAME TABLE moves the table, its columns, and the keys that named the old name', () => {
  const root = fixture();
  try {
    assert.equal(run(SCRIPT, ['--root', root]).status, 0);
    const text = fs.readFileSync(path.join(root, 'docs/architecture/erd.puml'), 'utf8');
    const drawn = entities(text);
    assert.ok(drawn.accounts, 'accounts is drawn');
    assert.deepEqual(drawn.accounts, ['id', 'email'], 'with the columns app_users had');
    assert.ok(!drawn.users_legacy, 'the table dropped after the rename is not drawn');
    const keys = relations(text);
    assert.deepEqual(keys.find((k) => k.child === 'record_verifications'),
      { child: 'record_verifications', parent: 'accounts', column: 'key_id' },
      'the key written against app_users now points at the table it was renamed to');
    assert.deepEqual(keys.find((k) => k.child === 'follows'),
      { child: 'follows', parent: 'accounts', column: 'author_id' });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a view is drawn as a view, and nothing declares a key against one', () => {
  const root = fixture();
  try {
    assert.equal(run(SCRIPT, ['--root', root]).status, 0);
    const text = fs.readFileSync(path.join(root, 'docs/architecture/erd.puml'), 'utf8');
    const drawn = entities(text);
    assert.ok(drawn.app_users && drawn.users, 'both views are drawn');
    assert.deepEqual(drawn.app_users, ['id', 'email'], 'with the columns their SELECT exposes');
    const viewPackage = text.slice(text.indexOf('package "Views'));
    assert.ok(viewPackage.includes('entity "app_users"'), 'views sit in their own package');
    for (const key of relations(text)) {
      assert.ok(!['app_users', 'users'].includes(key.parent),
        `${key.child}.${key.column} is drawn against the view ${key.parent}`);
      assert.ok(!['app_users', 'users'].includes(key.child),
        `${key.child} is a view and cannot hold a foreign key`);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('--check fails when the drawing and the migrations disagree', () => {
  const root = fixture();
  try {
    assert.equal(run(SCRIPT, ['--root', root]).status, 0);
    const out = path.join(root, 'docs/architecture/erd.puml');
    const current = run(SCRIPT, ['--root', root, '--check']);
    assert.equal(current.status, 0, 'the file just written is current');
    assert.match(current.stdout, /matches \d+ objects/);
    fs.appendFileSync(out, "' a line nobody generated\n");
    const stale = run(SCRIPT, ['--root', root, '--check']);
    assert.equal(stale.status, 1, 'a hand-edited erd.puml is stale');
    assert.match(stale.stdout, /erd\.puml is stale/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the committed erd.puml is what this checkout generates', () => {
  const check = run(SCRIPT, ['--check']);
  assert.equal(check.status, 0,
    `docs/architecture/erd.puml is stale, run python3 docs/architecture/tools/make-erd.py:\n${check.stdout}${check.stderr}`);
});

test('the drawing holds the columns the constraint-keyword bug dropped', () => {
  const drawn = entities(fs.readFileSync(path.join(ROOT, 'docs', 'architecture', 'erd.puml'), 'utf8'));
  assert.ok(drawn.verification_runs.includes('checked'), 'verification_runs.checked');
  assert.ok(drawn.record_verifications.includes('checked_at'), 'record_verifications.checked_at');
  assert.ok(drawn.accounts && drawn.accounts.includes('username'), 'accounts is a table with its own columns');
});

test('no key is drawn against a view', () => {
  const text = fs.readFileSync(path.join(ROOT, 'docs', 'architecture', 'erd.puml'), 'utf8');
  const keys = relations(text);
  const againstAView = keys.filter((k) => ['app_users', 'users'].includes(k.parent));
  assert.deepEqual(againstAView, [], 'the keys that named app_users point at accounts, the table it became');
  const toAccounts = keys.filter((k) => k.parent === 'accounts');
  assert.ok(toAccounts.length >= 17,
    `at least the seventeen keys 001_schema.sql wrote against app_users, got ${toAccounts.length}`);
});

test('the counting script finds the drawing and the migrations in agreement', () => {
  const counted = run(COUNTER, [ROOT]);
  assert.equal(counted.status, 0, counted.stderr);
  assert.match(counted.stdout, /the drawing matches the migrations/,
    `count-schema-objects.py disagrees with the drawing:\n${counted.stdout}`);
  assert.doesNotMatch(counted.stdout, /NOT drawn|drawn but not in the migrations|drawn more than once/);
});
