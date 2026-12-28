'use strict';
/**
 * A fresh deployment has an admin, or it does not start.
 *
 * WHY. `docs/DEPLOYMENT.md` used to say that no deployment shape creates an administrator. It was
 * true, and it meant `docker compose up` produced a stack where the admin console - approvals,
 * reports, connectors, the governance surface - was unreachable until somebody remembered to run
 * `npm run create-admin` by hand. Found by deploying one: every check green, and nothing to sign in
 * to as an admin. The stack now asks for the account up front and creates it on first boot.
 *
 * The decision is a pure function of two facts (is there an admin, were credentials given), so it is
 * tested here without a database; the wiring that calls it is checked in the deploy-contract guard.
 */
const test = require('node:test');
const assert = require('node:assert');
const { decide, credentialsFrom, ensureAdmin, MIN_PASSWORD_LENGTH } = require('../scripts/admin/ensure-admin');

const creds = (over = {}) => ({ email: 'ops@example.com', password: 'x'.repeat(MIN_PASSWORD_LENGTH), name: '', ...over });

test('an existing admin is left completely alone, whatever the environment says', () => {
  const decision = decide({ admins: 1, credentials: creds({ password: 'a-different-password' }) });
  assert.equal(decision.action, 'skip');
  assert.match(decision.reason, /already exist/);
});

test('no admin and no credentials is a refusal that names the fix', () => {
  assert.throws(() => decide({ admins: 0, credentials: creds({ email: '' }) }), /ADMIN_EMAIL \/ ADMIN_PASSWORD are not both set/);
  assert.throws(() => decide({ admins: 0, credentials: creds({ password: '' }) }), /ADMIN_EMAIL \/ ADMIN_PASSWORD are not both set/);
});

test('the refusal says what the state is and how to leave it', () => {
  try {
    decide({ admins: 0, credentials: creds({ email: '' }) });
    assert.fail('should have refused');
  } catch (err) {
    assert.match(err.message, /nobody can sign in to as an admin cannot be administered/);
    assert.match(err.message, /npm run create-admin/);
  }
});

test('a weak or malformed credential is refused rather than used', () => {
  assert.throws(() => decide({ admins: 0, credentials: creds({ password: 'short' }) }), /at least 12 characters/);
  assert.throws(() => decide({ admins: 0, credentials: creds({ email: 'not-an-email' }) }), /not an email address/);
});

test('no admin with usable credentials is the one case that creates one', () => {
  const decision = decide({ admins: 0, credentials: creds() });
  assert.equal(decision.action, 'create');
  assert.match(decision.reason, /creating ops@example\.com/);
});

test('the credentials are read from the names the compose file sets', () => {
  const read = credentialsFrom({ ADMIN_EMAIL: '  Ops@Example.com ', ADMIN_PASSWORD: 'pw', ADMIN_NAME: 'Ops' });
  assert.deepEqual(read, { email: 'ops@example.com', password: 'pw', name: 'Ops' });
  assert.deepEqual(credentialsFrom({}), { email: '', password: '', name: '' });
});

test('ensureAdmin creates nothing when an admin exists, and does create one when none does', async () => {
  const calls = [];
  const createAdmin = async (c) => calls.push(c);

  const existing = await ensureAdmin({ queryOne: async () => ({ c: 2 }), createAdmin, environment: {}, log: () => {} });
  assert.equal(existing.created, false);
  assert.equal(calls.length, 0);

  const fresh = await ensureAdmin({
    queryOne: async () => ({ c: 0 }),
    createAdmin,
    environment: { ADMIN_EMAIL: 'ops@example.com', ADMIN_PASSWORD: 'x'.repeat(12) },
    log: () => {},
  });
  assert.equal(fresh.created, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].email, 'ops@example.com');
});

test('the deploy path runs it: the entrypoint and the k8s Job both call ensure-admin', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const root = path.join(__dirname, '..');
  const entrypoint = fs.readFileSync(path.join(root, 'scripts', 'docker', 'docker-entrypoint.sh'), 'utf8');
  /* the fold moved it into scripts/admin/, and the entrypoint calls the new path */
  assert.match(entrypoint, /node scripts\/admin\/ensure-admin\.js/, 'the container creates the admin before it starts');
  const job = fs.readFileSync(path.join(root, 'deploy', 'k8s', '08-migrate-job.yaml'), 'utf8');
  assert.match(job, /node scripts\/admin\/ensure-admin\.js/, 'the Kubernetes Job creates it too');
  const compose = fs.readFileSync(path.join(root, 'docker-compose.yml'), 'utf8');
  assert.match(compose, /ADMIN_EMAIL: \$\{ADMIN_EMAIL:\?/, 'compose refuses to start without an admin email');
  assert.match(compose, /ADMIN_PASSWORD: \$\{ADMIN_PASSWORD:\?/, 'and without a password');
  /* Compose refuses to start without the two values, so the CI stack has to supply them - and the
     smoke job signs in as that account, which is the one place the whole path runs for real. */
  const smoke = fs.readFileSync(path.join(root, '.github', 'workflows', 'stack-smoke.yml'), 'utf8');
  assert.match(smoke, /ADMIN_EMAIL=/, 'the smoke job hands the stack an admin email');
  assert.match(smoke, /ADMIN_PASSWORD=/, 'and a password');
  assert.match(smoke, /auth\/login/, 'and signs in as that admin, so CI proves the stack is administrable');
});
