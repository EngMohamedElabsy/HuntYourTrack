'use strict';
/**
 * A stack nobody can administer is not a deployment. This makes sure a fresh one has an admin.
 *
 * WHY. `docs/DEPLOYMENT.md` used to say, in as many words, that no deployment shape creates an
 * administrator: `docker compose up` seeded the student and employer demo seats and stopped there,
 * so the admin console - approvals, reports, connectors, the governance surface - was unreachable
 * until somebody remembered to run `npm run create-admin` by hand. Every check passes on that
 * stack, and it cannot be run. Found by deploying one.
 *
 * So the container stack now asks for the account up front (ADMIN_EMAIL and ADMIN_PASSWORD, the way
 * it already asks for the database passwords) and this step creates it when there is no admin yet.
 * It is deliberately narrow:
 *
 *   - an admin already exists -> nothing happens, whatever the environment says. A restart, a
 *     re-seed or a changed password on the host must never rewrite an account somebody is using.
 *   - no admin, and the two variables are set -> one admin, created through the same code path as
 *     `npm run create-admin`.
 *   - no admin, and they are missing or too weak -> refuse, with the reason. Starting anyway is the
 *     state this exists to end.
 *
 * The query runner is injected so the decision can be tested without a database.
 */
const MIN_PASSWORD_LENGTH = 12;

/** How many admins the database holds, counted through the same view the API and create-admin read. */
const ADMIN_COUNT_SQL = "SELECT COUNT(*) AS c FROM app_users WHERE role = 'admin'";

function credentialsFrom(environment = process.env) {
  const email = String(environment.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(environment.ADMIN_PASSWORD || '');
  const name = String(environment.ADMIN_NAME || '').trim();
  return { email, password, name };
}

/**
 * What to do, decided from the two facts that matter: is there an admin, and were credentials given.
 * Returns {action: 'skip'|'create', reason} or throws with the sentence an operator needs.
 */
function decide({ admins, credentials }) {
  if (admins > 0) {
    return { action: 'skip', reason: `${admins} admin account(s) already exist` };
  }
  if (!credentials.email || !credentials.password) {
    throw new Error(
      'no admin account exists and ADMIN_EMAIL / ADMIN_PASSWORD are not both set. A stack nobody can '
      + 'sign in to as an admin cannot be administered: set both (docker-compose.yml requires them) '
      + 'and start again, or create one by hand with: npm run create-admin -- --email you@example.com',
    );
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(credentials.email)) {
    throw new Error(`ADMIN_EMAIL is not an email address: ${credentials.email}`);
  }
  if (credentials.password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`ADMIN_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters; it is ${credentials.password.length}`);
  }
  return { action: 'create', reason: `no admin exists; creating ${credentials.email}` };
}

async function countAdmins(queryOne) {
  const row = await queryOne(ADMIN_COUNT_SQL);
  return Number((row && row.c) || 0);
}

/**
 * @param {object} options
 * @param {(sql: string) => Promise<object|null>} options.queryOne  reads the admin count
 * @param {() => Promise<unknown>} options.createAdmin             runs `npm run create-admin`
 * @param {object} [options.environment]                           defaults to process.env
 * @param {(line: string) => void} [options.log]
 */
async function ensureAdmin({ queryOne, createAdmin, environment = process.env, log = console.log } = {}) {
  const admins = await countAdmins(queryOne);
  const credentials = credentialsFrom(environment);
  const decision = decide({ admins, credentials });
  if (decision.action === 'skip') {
    log(`[admin] ${decision.reason}; leaving them alone`);
    return { created: false, reason: decision.reason };
  }
  log(`[admin] ${decision.reason}`);
  await createAdmin(credentials);
  return { created: true, email: credentials.email };
}

async function main() {
  const { one, pool } = require('../backend/db/mysql');
  const { spawnSync } = require('node:child_process');
  const path = require('node:path');

  const createAdmin = async ({ email, name }) => {
    const args = [path.join(__dirname, '..', 'backend', 'seed', 'create-admin.js'), '--email', email];
    if (name) args.push('--name', name);
    // the password travels in the environment, never in argv: a process list is readable
    const result = spawnSync(process.execPath, args, { stdio: 'inherit', env: { ...process.env } });
    if (result.status !== 0) throw new Error(`create-admin exited ${result.status}`);
  };

  try {
    await ensureAdmin({ queryOne: (sql) => one(sql), createAdmin });
  } finally {
    /* The pool holds the event loop open: without this the entrypoint stops here forever, after
       printing that the admin was created, and the container never starts the server. Found by
       running the entrypoint rather than by reading it. */
    await pool.end().catch(() => {});
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`[admin] ${err.message}`);
    process.exit(1);
  });
}

module.exports = { ensureAdmin, decide, credentialsFrom, countAdmins, MIN_PASSWORD_LENGTH };
