/* The MySQL router refuses a provider sign-in by name.
 *
 * Its own file on purpose: this process must load backend/routes/auth.api.routes.js with the
 * database and the auth middleware replaced, and any earlier require of backend/app.js would put
 * the real module in the cache first. tests/provider-role.test.js covers the lite layer and the
 * browser wiring; this covers the one stack that cannot store the role yet.
 *
 * The row below is a provider row, which exists only where 030_provider_accounts.sql has run. The
 * legacy `users` view maps every role it does not know to role_id 1, so a silent fall-back to
 * student is the failure this refusal exists to prevent.
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const Module = require('node:module');
const bcrypt = require('bcryptjs');

const ROOT = path.join(__dirname, '..');

test('the MySQL router refuses a provider sign-in by name instead of reading it as a student', async () => {
  /* No MySQL here, so the handler runs with only the database, mongo and the auth middleware
     replaced. The row is a provider row, which exists only where 030_provider_accounts.sql has run;
     the legacy `users` view maps every role it does not know to role_id 1, so a silent fall-back is
     the failure this refusal exists to prevent. */
  const Module = require('node:module');
  const bcrypt = require('bcryptjs');
  const providerHash = bcrypt.hashSync('ProviderPass123!', 4);
  const statements = [];
  const stub = (relative, exports) => {
    const full = path.join(ROOT, relative);
    return { [full]: exports, [`${full}.js`]: exports };
  };
  const fakes = Object.assign(
    {},
    stub('backend/db/mysql', {
      one: (sql, params) => { statements.push([sql, params]); return { id: 7, uuid: 'u-7', email: 'provider@example.test', password_hash: providerHash, full_name: 'Coursera', role: 'provider', status: 'active', provider_slug: 'coursera' }; },
      query: (sql, params) => { statements.push([sql, params]); return []; },
      queryAll: (sql, params) => { statements.push([sql, params]); return []; },
      transaction: async () => { throw new Error('no transaction in this test'); },
    }),
    stub('backend/db/mongo', { logEvent: async () => {}, insertOne: async () => {}, find: async () => [] }),
    stub('backend/middleware/auth', {
      requireAuth: (req, res, next) => { req.user = { id: 7, role: 'provider' }; next(); },
      requireRole: () => (req, res, next) => next(),
      requireScope: () => (req, res, next) => next(),
      sha256: (value) => `sha-${String(value).length}`,
    })
  );
  const originalLoad = Module._load;
  Module._load = function load(request, parent, isMain) {
    let resolved = null;
    try { resolved = Module._resolveFilename(request, parent, isMain); } catch (err) { resolved = null; }
    if (resolved && fakes[resolved]) return fakes[resolved];
    return originalLoad.apply(this, arguments);
  };
  const express = require('express');
  const router = require('../backend/routes/auth.api.routes');
  Module._load = originalLoad;

  const app = express();
  app.use(express.json());
  app.use('/api/v1/auth', router);
  app.use((err, req, res, next) => res.status(err.status || 500).json({ success: false, error: err.message }));
  const server = app.listen(0);
  const url = `http://127.0.0.1:${server.address().port}/api/v1/auth/login`;

  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'provider@example.test', password: 'ProviderPass123!' }),
  }).then(async (res) => {
    const body = await res.json();
    server.close();
    assert.equal(res.status, 403, 'a provider row is refused, not signed in');
    assert.match(body.error, /030_provider_accounts\.sql/, 'the sentence names the migration that would enable it');
    assert.match(body.error, /not enabled on this server/i, 'and says the role is not enabled here');
    assert.doesNotMatch(body.error, /invalid email or password/i, 'it is not a credential failure');
    assert.equal(statements.filter(([sql]) => /INSERT INTO app_sessions/i.test(String(sql))).length, 0, 'no session was issued');
  });
});
