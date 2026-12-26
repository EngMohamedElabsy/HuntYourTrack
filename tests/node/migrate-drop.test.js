'use strict';
/*
 * A reset has to be able to run twice.
 *
 * `npm run reset` drops every object in the database and re-applies the migrations. It walked
 * information_schema.tables and issued DROP TABLE for every row, views included, and MySQL answers
 * that with "Failed to open the referenced table 'users'": `users` and `app_users` are views over
 * accounts, so the run stopped half way with roles, schema_migrations and both views still in
 * place. The first reset after the accounts chain landed worked because that schema had no views
 * yet; the second one fails, and every one after it. That is the case this file covers.
 *
 * The classification is tested on its own, without a database, because it is the part that was
 * wrong. The end-to-end proof runs when a database is reachable and the user can create the probe
 * database it works in; otherwise it says so and skips instead of failing a machine with no MySQL.
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { splitSchemaObjects } = require('../../backend/db/migrate');

const ROOT = require('../paths').ROOT;
const MIGRATE = path.join(ROOT, 'backend', 'db', 'migrate.js');
const PROBE_DB = 'hyt_reset_probe';

test('a view is separated from a table, whatever the driver calls the column', () => {
  const rows = [
    { t: 'accounts', kind: 'BASE TABLE' },
    { t: 'users', kind: 'VIEW' },
    { t: 'app_users', kind: 'VIEW' },
    { t: 'jobs', kind: 'BASE TABLE' },
  ];
  const { views, tables } = splitSchemaObjects(rows);
  assert.deepEqual(views.map((r) => r.t), ['users', 'app_users']);
  assert.deepEqual(tables.map((r) => r.t), ['accounts', 'jobs']);
});

test('the older column name and lower case are read the same way', () => {
  const { views, tables } = splitSchemaObjects([
    { t: 'users', table_type: 'VIEW' },
    { t: 'accounts', table_type: 'BASE TABLE' },
    { t: 'app_users', kind: 'view' },
  ]);
  assert.deepEqual(views.map((r) => r.t), ['users', 'app_users']);
  assert.deepEqual(tables.map((r) => r.t), ['accounts']);
});

test('nothing to drop is not an error', () => {
  assert.deepEqual(splitSchemaObjects([]), { views: [], tables: [] });
  assert.deepEqual(splitSchemaObjects(null), { views: [], tables: [] });
});

/** the reset, run against a database of its own, twice in a row */
test('reset runs twice on a schema that contains views', async (t) => {
  let mysql2 = null;
  try { mysql2 = require('mysql2/promise'); } catch { mysql2 = null; }
  if (!mysql2) return t.skip('mysql2 is not installed');

  const base = {
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || 'hyt_app',
    password: process.env.MYSQL_PASSWORD || '',
    allowPublicKeyRetrieval: true,
  };

  let admin = null;
  try {
    admin = await mysql2.createConnection(base);
    await admin.query(`CREATE DATABASE IF NOT EXISTS \`${PROBE_DB}\``);
  } catch (err) {
    if (admin) await admin.end().catch(() => {});
    return t.skip(`no database to reset, or no right to create ${PROBE_DB}: ${err.code || err.message}`);
  }

  const env = { ...process.env, MYSQL_DB: PROBE_DB };
  // --drop refuses without the database name typed back, and this test is not a terminal: the name
  // it passes is the probe database the environment above points at, so the drop cannot reach the
  // developer's own database by way of this file.
  const reset = () => spawnSync(process.execPath, [MIGRATE, '--drop', '--confirm-drop', PROBE_DB], { cwd: ROOT, encoding: 'utf-8', env, timeout: 120000 });

  try {
    // first reset: creates the schema, including the two views
    const first = reset();
    assert.equal(first.status, 0, `the first reset failed: ${first.stderr || first.stdout}`);
    assert.match(first.stdout, /applied 016_accounts\.sql/, 'the schema under test has views');

    // second reset: this is the one that used to die on DROP TABLE app_users
    const second = reset();
    assert.equal(second.status, 0, `the second reset failed: ${second.stderr || second.stdout}`);
    assert.match(second.stdout, /dropped \d+ table\(s\) and [1-9]\d* view\(s\)/, 'the second reset dropped the views it found');
    // "comes back whole" is a comparison, not a number written in this file: the count moved from
    // 41 to 42 when a later migration added a table, and a literal here fails a green reset for a
    // reason that has nothing to do with views.
    const schemaOf = (out) => {
      const match = /schema ready: (\d+) tables -> (.+)$/m.exec(out);
      return match ? { count: Number(match[1]), tables: match[2].trim() } : null;
    };
    const firstSchema = schemaOf(first.stdout);
    const secondSchema = schemaOf(second.stdout);
    assert.ok(firstSchema && secondSchema, 'both resets report the schema they built');
    assert.equal(
      secondSchema.count,
      firstSchema.count,
      `the second reset built ${secondSchema.count} table(s), the first built ${firstSchema.count}`
    );
    assert.equal(secondSchema.tables, firstSchema.tables, 'the second reset rebuilt a different set of tables');
    assert.ok(!/Failed to open the referenced table/.test(second.stderr), second.stderr);

    // and the tables the old code left behind are gone, not skipped
    const [left] = await admin.query(
      `SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = ? AND table_name = 'schema_migrations'`,
      [PROBE_DB]
    );
    assert.equal(Number(left[0].n), 1, 'schema_migrations is rebuilt, not left over');
  } finally {
    await admin.query(`DROP DATABASE IF EXISTS \`${PROBE_DB}\``).catch(() => {});
    await admin.end().catch(() => {});
  }
});
