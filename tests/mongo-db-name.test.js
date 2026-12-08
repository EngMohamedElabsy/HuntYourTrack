'use strict';
/*
 * The database the API reads has to be the database the seed writes.
 *
 * Two files resolved the Mongo name: config/env.js read MONGO_DB first and called it the older
 * alias, config/db.js read MONGO_DB_NAME only and ignored MONGO_DB. docker-compose sets
 * MONGO_DB_NAME, so nothing in the project's own stack showed it. A deployment that followed the
 * documented alias got the other behaviour: the seed filled Mongo, the API connected to
 * huntyourtrack_catalog, found nothing, and served the fallback JSON - which reads to a user as
 * "the database is empty" and to a developer as "the seed did not run".
 *
 * Each case runs in its own process, because getMongoDb connects once and remembers the answer:
 * a test that set both aliases in one process would prove nothing about either.
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const DB_MODULE = path.join(ROOT, 'backend', 'config', 'db.js');

const PROBE = `
const { getMongoDb } = require(${JSON.stringify(DB_MODULE)});
(async () => {
  const db = await getMongoDb();
  console.log(JSON.stringify(db ? { name: db.databaseName } : { error: 'mongo unreachable' }));
  process.exit(0);
})().catch((err) => {
  console.log(JSON.stringify({ error: err.message }));
  process.exit(0);
});
`;

/** connects the way getMongoDb does, in a fresh process, with the aliases the caller names */
function databaseName(alias) {
  const env = { ...process.env };
  delete env.MONGO_DB;
  delete env.MONGO_DB_NAME;
  Object.assign(env, alias);
  const out = spawnSync(process.execPath, ['-e', PROBE], { cwd: ROOT, encoding: 'utf-8', env, timeout: 30000 });
  const line = String(out.stdout || '').trim().split('\n').filter(Boolean).pop();
  assert.ok(line, `the probe printed nothing (stderr: ${out.stderr})`);
  const parsed = JSON.parse(line);
  assert.ok(!parsed.error, `the probe could not connect: ${parsed.error}`);
  return parsed.name;
}

test('MONGO_DB alone is the database the API connects to', () => {
  assert.equal(databaseName({ MONGO_DB: 'hyt_alias_probe' }), 'hyt_alias_probe');
});

test('MONGO_DB_NAME alone is the database the API connects to', () => {
  assert.equal(databaseName({ MONGO_DB_NAME: 'hyt_alias_probe_named' }), 'hyt_alias_probe_named');
});

test('MONGO_DB wins when both are set, as config/env.js says it does', () => {
  assert.equal(
    databaseName({ MONGO_DB: 'hyt_alias_probe_both', MONGO_DB_NAME: 'hyt_alias_probe_ignored' }),
    'hyt_alias_probe_both'
  );
});
