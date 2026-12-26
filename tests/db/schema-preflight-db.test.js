'use strict';
/*
 * An app booted against a database that is missing a migration has to say so.
 *
 * This is the case that produced scattered 500s: the database answers, it has 41 of 49 tables, so
 * the old /api/v1/health answered 200 "ok" and each route that read a missing table failed on its
 * own with "Internal server error". The check now reads schema_migrations against the manifest, so
 * the same database answers 503 with the migration to run.
 *
 * It works in a database of its own, because the point is a ledger that is short by one: touching
 * the real one would make every other suite's health read look broken. When no database is
 * reachable, or the user cannot create the probe database, it skips and says why - the same rule
 * tests/migrate-drop.test.js follows.
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { loadPlan } = require('../../backend/db/migration-plan');

const ROOT = require('../paths').ROOT;
const MIGRATE = path.join(ROOT, 'backend', 'db', 'migrate.js');
const PROBE_DB = 'hyt_preflight_probe';
const PLAN = loadPlan().map((entry) => entry.file);

function baseConnection() {
  return {
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || 'hyt_app',
    password: process.env.MYSQL_PASSWORD || '',
    allowPublicKeyRetrieval: true,
  };
}

test('an app on a database that is one migration behind answers 503, and 200 once it is caught up', async (t) => {
  let mysql2 = null;
  try { mysql2 = require('mysql2/promise'); } catch { mysql2 = null; }
  if (!mysql2) return t.skip('mysql2 is not installed');

  let admin = null;
  try {
    admin = await mysql2.createConnection(baseConnection());
    await admin.query(`CREATE DATABASE IF NOT EXISTS \`${PROBE_DB}\``);
  } catch (err) {
    if (admin) await admin.end().catch(() => {});
    return t.skip(`no database to probe, or no right to create ${PROBE_DB}: ${err.code || err.message}`);
  }

  const env = { ...process.env, MYSQL_DB: PROBE_DB, DATABASE_MODE: 'full' };
  const migrated = spawnSync(process.execPath, [MIGRATE], { cwd: ROOT, encoding: 'utf-8', env, timeout: 180000 });
  if (migrated.status !== 0) {
    await admin.query(`DROP DATABASE IF EXISTS \`${PROBE_DB}\``).catch(() => {});
    await admin.end().catch(() => {});
    return t.skip(`the probe database could not be migrated: ${(migrated.stderr || migrated.stdout || '').slice(-300)}`);
  }

  // The app reads its database from the environment at require time, so point it at the probe
  // before anything in backend/ is loaded.
  process.env.MYSQL_DB = PROBE_DB;
  process.env.DATABASE_MODE = 'full';
  process.env.NODE_ENV = 'test';
  process.env.TOKEN_SECRET = process.env.TOKEN_SECRET || 'schema-preflight-db-test-secret-0123456789';

  const last = PLAN[PLAN.length - 1];
  const probe = await mysql2.createConnection({ ...baseConnection(), database: PROBE_DB });
  let server = null;

  try {
    await probe.query('DELETE FROM schema_migrations WHERE filename = ?', [last]);
    const [left] = await probe.query('SELECT COUNT(*) AS c FROM schema_migrations');
    assert.equal(Number(left[0].c), PLAN.length - 1, 'the probe database is one migration short');

    const { createApp } = require('../../backend/app');
    const app = createApp({ mode: 'full' });
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;

    const behind = await fetch(`${base}/api/v1/health`);
    const behindBody = await behind.json();
    assert.equal(behind.status, 503, 'a schema behind this build is not healthy');
    assert.equal(behindBody.status, 'degraded');
    assert.equal(behindBody.schema.ok, false);
    assert.deepEqual(behindBody.schema.missing, [last]);
    assert.equal(behindBody.schema.expected, PLAN.length);
    assert.equal(behindBody.schema.applied, PLAN.length - 1);
    assert.match(behindBody.problem, /npm run migrate/);

    // the ledger on its own answers the same way, so a check can gate on the status alone
    const schemaOnly = await fetch(`${base}/api/v1/health/schema`);
    const schemaBody = await schemaOnly.json();
    assert.equal(schemaOnly.status, 503);
    assert.deepEqual(schemaBody.missing, [last]);

    await probe.query('INSERT INTO schema_migrations (filename) VALUES (?)', [last]);
    const caughtUp = await fetch(`${base}/api/v1/health`);
    const caughtUpBody = await caughtUp.json();
    assert.equal(caughtUpBody.schema.ok, true, 'the same app reads the same database as complete once the row is back');
    assert.equal(caughtUpBody.schema.missing.length, 0);
    assert.equal(caughtUp.status, caughtUpBody.db.mongodb.connected ? 200 : 503);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await probe.query('INSERT IGNORE INTO schema_migrations (filename) VALUES (?)', [last]).catch(() => {});
    await probe.end().catch(() => {});
    await admin.query(`DROP DATABASE IF EXISTS \`${PROBE_DB}\``).catch(() => {});
    await admin.end().catch(() => {});
  }
});
