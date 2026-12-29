'use strict';
/**
 * The gate in front of the API, tested without a database.
 *
 * WHY THIS EXISTS. The owner's search page answered "72 catalogue results" over an empty body, and
 * every GET /api/v1/people behind it answered 503 "Unknown column 'u.full_name_ar'". The database
 * was one migration behind and nothing said so: the ledger comparison existed, but only /health
 * read it, so each route failed on its own with a driver error that cannot name a file.
 *
 * These tests hold the refusal to what it promises: one 503, the migration file named, the command
 * that applies it, /health still answering, and no request refused for a reason the gate invented.
 */
const assert = require('node:assert/strict');
const test = require('node:test');

const { createSchemaGate } = require('../../backend/middleware/schema-gate');

function harness(state, options = {}) {
  let reads = 0;
  const gate = createSchemaGate({
    mode: 'full',
    state: async () => { reads += 1; return state; },
    ttlMs: options.ttlMs === undefined ? 10000 : options.ttlMs,
    now: options.now,
  });
  const call = (path) => new Promise((resolve) => {
    const req = { path };
    const res = {
      statusCode: 200,
      body: null,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; resolve({ req, res: this, next: false }); return this; },
    };
    gate(req, res, () => resolve({ req, res, next: true }));
  });
  return { call, reads: () => reads };
}

test('a database that is behind is refused once, with the migration file named', async () => {
  const { call } = harness({
    ok: false,
    known: true,
    expected: 55,
    applied: 54,
    missing: ['055_accounts_full_name_ar.sql'],
    problem: '1 migration the plan lists has not been applied (first: 055_accounts_full_name_ar.sql). Run: npm run migrate',
  });
  const { res, next } = await call('/people');
  assert.equal(next, false, 'the request must not reach a route');
  assert.equal(res.statusCode, 503);
  assert.match(res.body.message, /055_accounts_full_name_ar\.sql/, 'the file is named in the sentence');
  assert.match(res.body.message, /npm run migrate/, 'and the command that applies it');
  assert.equal(res.body.hint, 'run npm run migrate');
  assert.deepEqual(res.body.schema.missing, ['055_accounts_full_name_ar.sql']);
  assert.equal(res.body.path, '/people');
});

test('a database the ledger matches is let through untouched', async () => {
  const { call } = harness({ ok: true, known: true, expected: 55, applied: 55, missing: [] });
  const { next, res } = await call('/people');
  assert.equal(next, true);
  assert.equal(res.statusCode, 200, 'nothing is written when the schema is right');
  assert.strictEqual(res.body, null);
});

test('/health is exempt: the endpoint that reports the state cannot be refused by it', async () => {
  const { call } = harness({ ok: false, known: true, expected: 55, applied: 54, missing: ['055_accounts_full_name_ar.sql'] });
  const { next } = await call('/health');
  assert.equal(next, true);
});

test('an unreadable ledger is not a refusal', async () => {
  const gate = createSchemaGate({
    mode: 'full',
    state: async () => { throw new Error('connect ECONNREFUSED'); },
  });
  let passed = false;
  await gate({ path: '/people' }, { status() { throw new Error('must not answer'); } }, () => { passed = true; });
  assert.equal(passed, true, 'an unreachable database has its own answer from the error handler');
});

test('lite mode never asks the database anything', async () => {
  const { call, reads } = harness({ ok: false, known: true, expected: 55, applied: 54, missing: ['055_accounts_full_name_ar.sql'] });
  const lite = createSchemaGate({ mode: 'lite', state: async () => { throw new Error('must not be called'); } });
  let passed = false;
  await lite({ path: '/people' }, {}, () => { passed = true; });
  assert.equal(passed, true);
  assert.equal(reads(), 0, 'the harness is unused in lite mode');
  assert.equal(typeof call, 'function');
});

test('the answer is cached for its ttl and re-read after it', async () => {
  let clock = 1000;
  const { call, reads } = harness(
    { ok: false, known: true, expected: 55, applied: 54, missing: ['055_accounts_full_name_ar.sql'] },
    { ttlMs: 10000, now: () => clock },
  );
  await call('/people');
  await call('/courses');
  assert.equal(reads(), 1, 'a burst of calls pays for one comparison');
  clock += 10001;
  await call('/jobs');
  assert.equal(reads(), 2, 'and a migrate followed by a reload is seen within the ttl');
});
