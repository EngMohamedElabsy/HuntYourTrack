'use strict';
/**
 * The boot path brings the schema up to date, without a database.
 *
 * WHY. backend/server.js now runs the migrator before it opens the port, so a checkout that is
 * behind catches up on `npm start`. He met the alternative twice: a search page drawing nothing over
 * a 503 that named a column, then the same thing two migrations later (057_employer_posting_stopped,
 * 058_account_media) with a command he had to know to type.
 *
 * The migrator takes a connection factory, so the whole run can be driven here against the REAL
 * manifest and the REAL .sql files with a fake connection standing in for MySQL. What that proves is
 * the part a unit test can: which files a behind ledger applies and in what order, that a matching
 * ledger writes nothing, that the output is one line rather than fifty-six, and that a failing file
 * names itself and stops the run. The live round trip is the Data Path job's business, where MySQL
 * and MongoDB are actually running.
 */
const assert = require('node:assert/strict');
const test = require('node:test');

const { runMigrations, loadPlan } = require('../../backend/db/migrate');

const plan = loadPlan();

function fakeConnection({ applied = [], failOn = null } = {}) {
  const writes = [];
  const state = { inserts: [], appliedSql: [], ended: false };
  const conn = {
    async query(sql, params) {
      const text = String(sql);
      if (/^\s*CREATE TABLE IF NOT EXISTS schema_migrations/i.test(text)) return [{}, []];
      if (/^\s*SELECT filename FROM schema_migrations/i.test(text)) return [applied.map((f) => ({ filename: f })), []];
      if (/^\s*INSERT INTO schema_migrations/i.test(text)) { state.inserts.push(params && params[0]); return [{}, []]; }
      if (/^\s*SELECT table_name/i.test(text)) return [[], []];
      /* Anything else is a migration file's own SQL. */
      if (failOn && text.includes(failOn)) {
        const err = new Error('Duplicate column name \'label\'');
        err.errno = 1060;
        throw err;
      }
      state.appliedSql.push(text.slice(0, 60));
      return [{}, []];
    },
    async end() { state.ended = true; },
  };
  return { conn, state, writes };
}

test('a ledger two migrations behind applies exactly those two, in manifest order', async () => {
  const behind = plan.slice(-2).map((p) => p.file);
  const recorded = plan.slice(0, -2).map((p) => p.file);
  const { conn, state } = fakeConnection({ applied: recorded });
  const lines = [];
  const result = await runMigrations({ quiet: true, connectionFactory: async () => conn, log: (l) => lines.push(l) });

  assert.deepEqual(result.applied, behind, 'the two unrecorded files, in the order the manifest lists them');
  assert.equal(result.total, plan.length);
  assert.deepEqual(state.inserts, behind, 'each one is recorded in the ledger');
  assert.equal(state.ended, true, 'the connection is closed');

  const summary = lines.filter((l) => /applied \d+ migration\(s\)/.test(l));
  assert.equal(summary.length, 1, 'one summary line, not one per file');
  assert.match(summary[0], new RegExp(`applied 2 migration\\(s\\): ${behind[0]}, ${behind[1]}`));
  assert.ok(!lines.some((l) => l.includes('skip ')), 'a quiet run does not print the skip list');
});

test('a ledger that matches the manifest prints one line and writes nothing', async () => {
  const recorded = plan.map((p) => p.file);
  const { conn, state } = fakeConnection({ applied: recorded });
  const lines = [];
  const result = await runMigrations({ quiet: true, connectionFactory: async () => conn, log: (l) => lines.push(l) });

  assert.deepEqual(result.applied, []);
  assert.deepEqual(state.inserts, [], 'nothing is recorded twice');
  assert.deepEqual(state.appliedSql, [], 'no migration file runs again');
  assert.equal(lines.length, 1, 'exactly one line');
  assert.match(lines[0], new RegExp(`schema up to date: ${plan.length} migration\\(s\\) recorded, nothing to apply`));
});

test('a failing migration names its file and stops the run', async () => {
  const target = plan[Math.min(3, plan.length - 1)];
  const recorded = plan.slice(0, plan.indexOf(target)).map((p) => p.file);
  const { conn, state } = fakeConnection({ applied: recorded });
  /* The fake throws on the first statement that is a migration file's own SQL, which is the file the
     ledger is about to apply, so the message has to carry that file's name. */
  const inner = conn.query.bind(conn);
  let migrationStatements = 0;
  conn.query = async (sql, params) => {
    const text = String(sql);
    if (!/^\s*(CREATE TABLE IF NOT EXISTS schema_migrations|SELECT filename FROM schema_migrations|INSERT INTO schema_migrations|SELECT table_name)/i.test(text)) {
      migrationStatements += 1;
      if (migrationStatements === 1) throw new Error("Duplicate column name 'label'");
    }
    return inner(sql, params);
  };

  await assert.rejects(
    () => runMigrations({ quiet: true, connectionFactory: async () => conn, log: () => {} }),
    (err) => {
      assert.match(err.message, new RegExp(`^${target.folder}/${target.file}: `), 'the failing file is named first');
      assert.match(err.message, /Duplicate column name/);
      return true;
    },
  );
  assert.deepEqual(state.inserts, [], 'a file that failed is not recorded as applied');
});
