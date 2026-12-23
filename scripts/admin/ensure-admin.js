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

/* The address used when a start has no administrator and nobody named one.
 *
 * It is not one of the five documented demo seats: those are other people's logins in the demo data,
 * and creating an administrator on an address that already exists would mean either promoting that
 * account or resetting its password - both of which this step must never do. */
const DEFAULT_ADDRESS = 'head-admin@huntyourtrack.local';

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
 *
 * `allowGenerated` is the start-up's case, not the container's: a person running `npm start` on a
 * laptop has not been asked for an administrator, and a stack nobody can sign into is worse than a
 * generated password. With it, no credentials means the documented local address and a password the
 * command generates and prints once; without it (the container, which sets both variables) the
 * refusal stands.
 */
function decide({ admins, credentials, allowGenerated = false }) {
  if (admins > 0) {
    return { action: 'skip', reason: `${admins} admin account(s) already exist` };
  }
  if (!credentials.email || !credentials.password) {
    if (allowGenerated) {
      return { action: 'create', generated: true, reason: `no administrator exists; creating ${credentials.email || DEFAULT_ADDRESS}` };
    }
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
  return { action: 'create', generated: false, reason: `no admin exists; creating ${credentials.email}` };
}

async function countAdmins(queryOne) {
  const row = await queryOne(ADMIN_COUNT_SQL);
  return Number((row && row.c) || 0);
}

/**
 * @param {object} options
 * @param {(sql: string, params?: any[]) => Promise<object|null>} options.queryOne  reads the admin count
 * @param {(email: string) => Promise<object|null>} [options.findAccount]  what that address already is
 * @param {(credentials: {email: string, name?: string}) => Promise<unknown>} options.createAdmin  runs create-admin
 * @param {object} [options.environment]                           defaults to process.env
 * @param {(line: string) => void} [options.log]
 * @param {boolean} [options.allowGenerated]                       see decide()
 */
async function ensureAdmin({ queryOne, findAccount, createAdmin, environment = process.env, log = console.log, allowGenerated = false } = {}) {
  const admins = await countAdmins(queryOne);
  const credentials = credentialsFrom(environment);
  const decision = decide({ admins, credentials, allowGenerated });
  if (decision.action === 'skip') {
    log(`[admin] ${decision.reason}; leaving them alone`);
    return { created: false, reason: decision.reason };
  }
  const email = credentials.email || DEFAULT_ADDRESS;
  const name = credentials.name;
  /* An address that is already an account with another role is left exactly as it is. Promoting it
   * would hand somebody else's login the console and reset the password they sign in with, which is
   * a change nobody asked this step to make. */
  if (typeof findAccount === 'function') {
    const held = await findAccount(email);
    if (held) {
      const role = String((held && held.role) || 'another role');
      log(`[admin] ${email} is already an account with the role ${role}; not promoting it and not touching it.`);
      log(`[admin] create an administrator under another address: node backend/seed/create-admin.js --email <address> --name "<name>"`);
      return { created: false, reason: `the address ${email} is already an account with the role ${role}`, email };
    }
  }
  log(`[admin] ${decision.reason}`);
  await createAdmin({ email, name });
  /* A password printed on every boot is a password in every log, so this line says where it came
   * from and the command prints a generated one exactly once, when it generates one. */
  log(decision.generated
    ? `[admin] created ${email}; its password is the one printed on the line above, generated for this boot - write it down, it is not shown again`
    : `[admin] created ${email}; its password is ADMIN_PASSWORD from the environment, not printed here`);
  return { created: true, email, generated: Boolean(decision.generated) };
}

async function main() {
  const { one, pool } = require('../../backend/db/mysql');
  const { spawnSync } = require('node:child_process');
  const path = require('node:path');

  const createAdmin = async ({ email, name }) => {
    const args = [path.join(__dirname, '..', '..', 'backend', 'seed', 'create-admin.js'), '--email', email];
    if (name) args.push('--name', name);
    // the password travels in the environment, never in argv: a process list is readable
    const result = spawnSync(process.execPath, args, { stdio: 'inherit', env: { ...process.env } });
    if (result.status !== 0) throw new Error(`create-admin exited ${result.status}`);
  };

  try {
    await ensureAdmin({
      queryOne: (sql) => one(sql),
      findAccount: (email) => one('SELECT role FROM app_users WHERE email = ?', [email]),
      createAdmin,
    });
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

module.exports = { ensureAdmin, decide, credentialsFrom, countAdmins, MIN_PASSWORD_LENGTH, DEFAULT_ADDRESS };
