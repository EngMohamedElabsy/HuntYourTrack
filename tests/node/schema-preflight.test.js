'use strict';
/**
 * The schema preflight, without a database.
 *
 * WHY. A database that stopped applying migrations answers SELECT VERSION() and has tables, so
 * /api/v1/health answered 200 "ok" and the routes that needed the missing tables answered 500 with
 * "Internal server error". This file pins the two pieces that fix that: the ledger comparison
 * (backend/db/schema-state.js) and the refusal shape (backend/app.js errorHandler), including the
 * case a dead database produces, which used to be an anonymous 500.
 *
 * The database-backed half - an app booted against a database missing a migration, answering 503 -
 * lives in tests/schema-preflight-db.test.js, because it needs a real MySQL to be worth anything.
 */
const test = require('node:test');
const assert = require('node:assert');

// the refusal shape is only interesting in the mode a deployment runs in
process.env.NODE_ENV = 'production';
// production refuses to boot without one (backend/controllers/auth.controller.js), which is itself
// worth knowing: a deployment that forgets TOKEN_SECRET fails at import, not at the first sign-in
process.env.TOKEN_SECRET = 'schema-preflight-test-secret-0123456789';

const express = require('express');
const { schemaState } = require('../../backend/db/schema-state');
const { loadPlan } = require('../../backend/db/migration-plan');

const PLAN = loadPlan().map((entry) => entry.file);
const runner = (names) => async () => names.map((filename) => ({ filename }));
const driverError = (errno, code, message) => Object.assign(new Error(message || 'driver error'), { errno, code });

test('every migration applied is the only thing that reads as ok', async () => {
  const state = await schemaState(runner(PLAN));
  assert.equal(state.ok, true);
  assert.equal(state.known, true);
  assert.equal(state.expected, PLAN.length);
  assert.equal(state.applied, PLAN.length);
  assert.deepEqual(state.missing, []);
  assert.strictEqual(state.problem, null);
});

test('one migration missing is named, counted, and carries the fix', async () => {
  const behind = PLAN.slice(0, PLAN.length - 1);
  const state = await schemaState(runner(behind));
  assert.equal(state.ok, false);
  assert.equal(state.applied, PLAN.length - 1);
  assert.deepEqual(state.missing, [PLAN[PLAN.length - 1]]);
  assert.match(state.problem, /schema behind/);
  assert.match(state.problem, new RegExp(`${PLAN.length - 1} of ${PLAN.length}`));
  assert.match(state.problem, new RegExp(PLAN[PLAN.length - 1].replace(/\./g, '\\.')));
  assert.match(state.problem, /npm run migrate/);
});

test('a database with no ledger has applied nothing, and says so rather than failing the read', async () => {
  const noLedger = async () => { throw driverError(1146, 'ER_NO_SUCH_TABLE', "Table 'x.schema_migrations' doesn't exist"); };
  const state = await schemaState(noLedger);
  assert.equal(state.ok, false);
  assert.equal(state.known, false);
  assert.equal(state.applied, 0);
  assert.equal(state.missing.length, PLAN.length);
  assert.match(state.problem, /npm run migrate/);
});

test('a connection failure is not reported as a schema failure', async () => {
  const down = async () => { throw driverError(-111, 'ECONNREFUSED', 'connect ECONNREFUSED 127.0.0.1:3306'); };
  await assert.rejects(() => schemaState(down), /ECONNREFUSED/);
});

test('a ledger row the plan no longer lists is reported, and does not fail the check', async () => {
  const state = await schemaState(runner([...PLAN, '999_renamed.sql']));
  assert.equal(state.ok, true);
  assert.deepEqual(state.extra, ['999_renamed.sql']);
});

/* ---- the refusal shape ------------------------------------------------------------------------ */

async function withApp(handler, fn) {
  const app = express();
  app.get('/boom', handler);
  const { errorHandler } = require('../../backend/app');
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/boom`);
    return { status: res.status, body: await res.json() };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('a missing table is a 503 that names the fix, not a masked 500', async () => {
  const { status, body } = await withApp(() => { throw driverError(1146, 'ER_NO_SUCH_TABLE', "Table 'x.message_reactions' doesn't exist"); });
  assert.equal(status, 503);
  assert.equal(body.code, 'SCHEMA_BEHIND');
  assert.match(body.error, /schema is behind/i);
  assert.match(body.error, /npm run migrate/);
  /* The driver's own facts are still reported, under `driver`: `code` now means the failure, so the
   * MySQL error number and name cannot live there any more. */
  assert.equal(body.driver.code, 'ER_NO_SUCH_TABLE');
  assert.equal(body.driver.errno, 1146);
  assert.equal(body.hint, 'run npm run migrate');
  assert.equal(body.error, body.message);
  assert.equal(body.success, false);
  assert.equal(body.status, 503);
  assert.match(body.source, /^backend\/[^\s:]+$/);
  assert.ok(body.fix);
});

test('a missing column is the same answer as a missing table', async () => {
  const { status, body } = await withApp(() => { throw driverError(1054, 'ER_BAD_FIELD_ERROR', "Unknown column 'resubmitted_at'"); });
  assert.equal(status, 503);
  assert.equal(body.code, 'SCHEMA_BEHIND');
  assert.equal(body.driver.errno, 1054);
});

test('a database that is not reachable is a 503 with its own code, not "Internal server error"', async () => {
  const { status, body } = await withApp(() => { throw driverError(-111, 'ECONNREFUSED', 'connect ECONNREFUSED 127.0.0.1:3306'); });
  assert.equal(status, 503);
  assert.equal(body.code, 'DB_UNREACHABLE');
  assert.match(body.error, /not reachable/i);
  assert.equal(body.driver.code, 'ECONNREFUSED');
  assert.strictEqual(body.driver.errno, undefined, 'a negative errno is not passed through as if it were a MySQL one');
});

test('any other failure keeps the catalogue sentence in production and still carries its driver facts', async () => {
  const { status, body } = await withApp(() => {
    const err = driverError(1062, 'ER_DUP_ENTRY', "Duplicate entry 'x' for key 'uq'");
    throw err;
  });
  assert.equal(status, 500);
  assert.equal(body.code, 'INTERNAL');
  /* The sentence is the catalogue's, because a driver's own sentence can carry the statement that
   * failed. The error number and name identify it just as well for an operator. */
  assert.doesNotMatch(body.error, /Duplicate entry/);
  assert.match(body.error, /did not plan for/);
  assert.equal(body.driver.code, 'ER_DUP_ENTRY');
  assert.equal(body.driver.errno, 1062);
});

test('a refusal the API raised itself keeps its status, its sentence and gains a code', async () => {
  const { ApiError } = require('../../backend/lib/http');
  const { status, body } = await withApp(() => { throw new ApiError(403, 'An administrator account cannot publish a profile.'); });
  assert.equal(status, 403);
  assert.equal(body.error, 'An administrator account cannot publish a profile.');
  assert.equal(body.code, 'FORBIDDEN');
  assert.match(body.source, /^tests\/[^\s:]+\.js$/);
});
