'use strict';
/**
 * A request with no credential is told to sign in; a token this server never issued is told that.
 *
 * WHY THIS EXISTS. Both used to answer AUTH_SESSION_UNKNOWN, because the guard handed an empty token
 * to the same explainer it uses for a token that did not resolve, and that explainer can only answer
 * "unknown". The catalogue keeps AUTH_REQUIRED and AUTH_SESSION_UNKNOWN apart - one is repaired by
 * signing in, the other by discarding a stored token - so the guard has to keep them apart too. The
 * probe list in tests/support/failure-probes.js could not catch it: every 401 there is answered by
 * the lite build's own guard, and this is the full-stack one.
 *
 * WHY IT CALLS THE GUARD DIRECTLY. The guard, the error and the envelope are the units under test,
 * and none of them needs a server: `next` receives the ApiError the guard raised and toBody() is the
 * body the error handler would send. Running it this way also keeps the suite runnable without a
 * database and without the HTTP stack, which is what makes it a check that runs on every commit.
 */
const test = require('node:test');
const assert = require('node:assert');

/* The guard is a unit of the server's answer, not of the database: it asks the session table only
 * when a token was sent, and this file only sends none. The database module is stubbed before the
 * guard loads so the suite runs with no MySQL and no driver installed - which is what lets it run on
 * every commit rather than only on a machine with a stack up. */
const Module = require('node:module');
const load = Module._load;
Module._load = function (request, parent, isMain) {
  if (/(^|[\/])db[\/]mysql$/.test(request)) {
    return { one: async () => null, query: async () => [], queryAll: async () => [] };
  }
  return load.call(this, request, parent, isMain);
};

const { requireAuth } = require('../../backend/middleware/auth');

/** Run the guard for one request and hand back the error it raised, or null. */
function guard(headers) {
  return new Promise((resolve) => {
    const req = { headers };
    const res = { on() {}, setHeader() {}, status() { return res; }, json() { return res; } };
    requireAuth(req, res, (err) => resolve(err || null));
  });
}

test('no Authorization header answers AUTH_REQUIRED', async () => {
  const err = await guard({});
  assert.ok(err, 'the guard refused the request');
  assert.equal(err.status, 401);
  assert.equal(err.code, 'AUTH_REQUIRED');
  const body = err.toBody('/api/v1/saves');
  assert.equal(body.success, false);
  assert.equal(body.code, 'AUTH_REQUIRED');
  assert.ok(body.fix && body.source, 'the answer names a fix and a source');
});

/* The other half - a token that was sent and did not resolve - answers AUTH_SESSION_UNKNOWN, and
 * reaching it needs a database: a bogus token is explained by asking the session table, and with no
 * database the answer is DB_UNREACHABLE instead. tests/support/failure-probes.js holds that case
 * against the lite build, which keeps its sessions in a file; this file proves the half that needs
 * nothing but the guard. */
