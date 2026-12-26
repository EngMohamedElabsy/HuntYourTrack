'use strict';
/**
 * Applies the migrations database/mysql/manifest.json lists, in the order it lists them, once each,
 * and records the file name of each in schema_migrations.
 *
 * The files live in one folder per role (core, provider, employer, student, admin) and the folders
 * are a taxonomy, not a schedule: the schedule is the manifest's list. Nothing here sorts file
 * names, so a migration's position is a decision written down in that file rather than a side
 * effect of what the file happens to be called.
 *
 * IDENTITY. schema_migrations keys on the file NAME, not its path, and that is deliberate: it is
 * what let every file move into a role folder without a database that had already run it applying
 * it a second time. The other half of that bargain is that a file is never renamed - a rename
 * reads as a new migration, and a migration is not written to survive being applied twice. See
 * database/mysql/README.md.
 *
 *   node backend/db/migrate.js          -- apply what the manifest lists and the database has not seen
 *   node backend/db/migrate.js --drop   -- drop every table and view, then apply all of it
 *
 * --drop is the one command here that destroys data, and it destroys everything in whatever
 * MYSQL_DB names - a name the person typing `npm run reset` cannot see, because it lives in .env.
 * So it says what it is about to destroy and asks for that name back before it does it: typed at a
 * terminal, or passed as `--confirm-drop NAME` (CONFIRM_DROP_DATABASE=NAME does the same for a
 * caller that cannot type). With neither, it refuses and drops nothing.
 */
const fs = require('fs');
const path = require('path');
const readline = require('node:readline');
const mysql = require('mysql2/promise');
const env = require('../config/env');
const { describeMissing } = require('./local-ports');
const { main: repairRegistry } = require('../../scripts/ci/repair-registry-certificate');

// The order lives in database/mysql/manifest.json and the checks on it live in migration-plan.js,
// which needs no database driver - the suite reads the plan without one.
const { loadPlan, appliedButMissing, SQL_ROOT, MANIFEST_FILE } = require('./migration-plan');

/**
 * The two kinds of object a reset has to remove, separated, because they are not removed the same
 * way: a view has to go before the table it reads, and DROP TABLE on a view is an error.
 */
function splitSchemaObjects(rows) {
  const views = [];
  const tables = [];
  for (const row of rows || []) {
    const kind = String((row && (row.kind || row.table_type)) || '').toUpperCase();
    if (kind === 'VIEW') views.push(row);
    else tables.push(row);
  }
  return { views, tables };
}

/**
 * The database a drop would empty, and where it is. Read from the same environment the connection
 * uses, so the line that names it and the connection that empties it cannot disagree.
 */
function dropTarget(environment = process.env) {
  return {
    database: String(environment.MYSQL_DB || 'huntyourtrack').trim(),
    host: String(environment.MYSQL_HOST || '127.0.0.1').trim(),
    port: String(environment.MYSQL_PORT || 3306).trim(),
  };
}

/**
 * The name a caller offered as confirmation, from `--confirm-drop NAME`, `--confirm-drop=NAME`, or
 * CONFIRM_DROP_DATABASE. Empty means nobody confirmed anything, which is a refusal, not a default.
 */
function dropConfirmation(argv = [], environment = process.env) {
  const args = Array.isArray(argv) ? argv : [];
  for (let i = 0; i < args.length; i += 1) {
    const arg = String(args[i]);
    if (arg === '--confirm-drop') return String(args[i + 1] || '').trim();
    if (arg.startsWith('--confirm-drop=')) return arg.slice('--confirm-drop='.length).trim();
  }
  return String(environment.CONFIRM_DROP_DATABASE || '').trim();
}

/** What a drop would take with it. A courtesy for the reader: the refusal does not depend on it. */
async function inventoryOfDrop(target) {
  let conn = null;
  try {
    conn = await mysql.createConnection({
      host: target.host,
      port: Number(target.port),
      user: env.mysql.user,
      password: env.mysql.password,
      database: target.database,
      allowPublicKeyRetrieval: true,
    });
    const [objects] = await conn.query(
      'SELECT table_name AS t, table_type AS kind FROM information_schema.tables WHERE table_schema = DATABASE()'
    );
    const { views, tables } = splitSchemaObjects(objects);
    let accounts = null;
    try {
      const [rows] = await conn.query('SELECT COUNT(*) AS n FROM accounts');
      accounts = Number(rows[0].n);
    } catch {
      accounts = null; /* an older schema, or no accounts table yet */
    }
    return { tables: tables.length, views: views.length, accounts };
  } catch {
    return null;
  } finally {
    if (conn) await conn.end().catch(() => {});
  }
}

/** One line from the terminal. Only called when stdin is a TTY. */
function askLine(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

/**
 * Say what --drop destroys and make a person name it, or refuse and drop nothing.
 *
 * The failure this prevents is not hypothetical: a reset run from a checkout whose .env named the
 * wrong database emptied the one holding the only copy of the accounts, and the person typing it
 * had no way to see which database that was. Naming it back is the whole check.
 */
async function confirmDropOrExit(argv = process.argv.slice(2), environment = process.env) {
  const target = dropTarget(environment);
  const where = `${target.host}:${target.port}/${target.database}`;
  const offered = dropConfirmation(argv, environment);

  if (offered) {
    if (offered === target.database) {
      console.log(`[migrate] dropping every table and view in ${where}`);
      return;
    }
    console.error(`[migrate] refused: the confirmation said "${offered}" and MYSQL_DB names "${target.database}". Nothing was dropped.`);
    process.exit(1);
  }

  const inventory = await inventoryOfDrop(target);
  const what = inventory
    ? `${inventory.tables} table(s) and ${inventory.views} view(s), including ${inventory.accounts === null ? 'an unknown number of' : inventory.accounts} account row(s)`
    : 'every table and view (the database did not answer, so they could not be counted)';
  console.error(`[migrate] --drop destroys ${what} in ${where}.`);
  console.error('[migrate] There is no undo. The seed rebuilds the schema and the catalogue; it does not bring back accounts, postings, applications or saved items.');

  if (!process.stdin.isTTY) {
    console.error(`[migrate] Refused: nothing was dropped. Run this in a terminal and type the database name, or pass --confirm-drop ${target.database} (or CONFIRM_DROP_DATABASE=${target.database}) if the caller already named it.`);
    process.exit(1);
  }

  const answer = await askLine(`Type the database name (${target.database}) to drop everything in it, or anything else to stop: `);
  if (String(answer).trim() !== target.database) {
    console.error('[migrate] Refused: nothing was dropped.');
    process.exit(1);
  }
  console.log(`[migrate] dropping every table and view in ${where}`);
}

/* A deployment's migrate Job runs with readOnlyRootFilesystem, and the repair writes into the app
   tree. The flag is explicit so the skip is a decision someone made, not a failure nobody noticed. */
/** Which copies carry an invented key right now, and which files they are. */
function registryDrift() {
  const { detectCopies, SHIPPED, COPIES } = require('../../scripts/ci/repair-registry-certificate');
  const result = detectCopies(SHIPPED, COPIES);
  const files = Object.entries(result.copies)
    .filter(([, outcome]) => outcome.removed.length > 0)
    .map(([file, outcome]) => `${path.relative(path.join(__dirname, '..', '..'), file).split(path.sep).join('/')} (${outcome.removed.length})`);
  return { total: result.total, files };
}

function skipRegistryRepair(environment = process.env) {
  const value = String(environment.HYT_SKIP_REGISTRY_REPAIR || '').trim().toLowerCase();
  return value === '1' || value === 'true' || value === 'yes';
}

/**
 * Bring the database up to the manifest, and say what it did.
 *
 * This was the body of the CLI, and the CLI was the only caller: a server started with `npm start`
 * served whatever schema the machine happened to hold, and the owner met the consequence twice -
 * a search page drawing nothing over a 503 that named a column, then the same thing two migrations
 * later. The migrator is now callable from the boot path (backend/server.js) as well as from the
 * command, so a checkout that is behind catches up before the port opens.
 *
 * Quiet mode is for the boot path: the ledger skip lines are fifty-six lines of "already applied"
 * that bury the one line that matters, so a quiet run prints the plan line and one summary, and
 * nothing per file. It never skips work - the same files are read and the same statements run.
 *
 * @param {object} [options]
 * @param {boolean} [options.quiet] one summary line instead of a line per file
 * @param {boolean} [options.drop] drop every table and view first (the CLI's --drop)
 * @param {() => Promise<any>} [options.connectionFactory] for tests; defaults to the real pool config
 * @param {(line: string) => void} [options.log]
 * @returns {Promise<{applied: string[], recorded: number, total: number}>}
 */
async function runMigrations(options = {}) {
  const quiet = options.quiet === true;
  const drop = options.drop === true;
  const log = typeof options.log === 'function' ? options.log : (line) => console.log(line);
  const connect = typeof options.connectionFactory === 'function'
    ? options.connectionFactory
    : () => mysql.createConnection({
      host: env.mysql.host,
      port: env.mysql.port,
      user: env.mysql.user,
      password: env.mysql.password,
      database: env.mysql.database,
      multipleStatements: true,
      charset: 'utf8mb4',
      // MySQL 8 defaults to caching_sha2_password; this keeps a plain TCP
      // connection working without TLS on a local install.
      allowPublicKeyRetrieval: true,
    });
  const plan = loadPlan();
  const conn = await connect();

  if (drop) {
    // information_schema.tables holds views and tables together, and MySQL will not DROP TABLE a
    // view: it answers "Failed to open the referenced table 'users'" and stops the run half way,
    // leaving roles, schema_migrations and the users views behind with schema_migrations still
    // populated. The first reset after the accounts chain landed worked because that schema had no
    // views; the second one is where it bites, and it bites every time after that.
    const [objects] = await conn.query(
      'SELECT table_name AS t, table_type AS kind FROM information_schema.tables WHERE table_schema = DATABASE()'
    );
    const { views, tables } = splitSchemaObjects(objects);
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const row of views) await conn.query(`DROP VIEW IF EXISTS \`${row.t}\``);
    for (const row of tables) await conn.query(`DROP TABLE IF EXISTS \`${row.t}\``);
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    log(`[migrate] dropped ${tables.length} table(s) and ${views.length} view(s)`);
  }

  await conn.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       filename   VARCHAR(160) NOT NULL,
       applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
       PRIMARY KEY (filename)
     ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
  );
  const [appliedRows] = await conn.query('SELECT filename FROM schema_migrations');
  const applied = new Set(appliedRows.map((r) => r.filename));

  if (!quiet) log(`[migrate] plan: ${plan.length} migration(s) from database/mysql/${MANIFEST_FILE}, folders ${[...new Set(plan.map((p) => p.folder))].join(', ')}`);
  const appliedNowList = [];
  let appliedNow = 0;
  for (const { folder, file, path: filePath } of plan) {
    if (applied.has(file)) {
      if (!quiet) log(`[migrate] skip ${file} (already applied)`);
      continue;
    }
    const sql = fs.readFileSync(filePath, 'utf8');
    try {
      await conn.query(sql);
    } catch (err) {
      // The file is named here, not only the database's message: a failure that says
      // "Duplicate column name 'label'" and nothing else sends the reader through the whole
      // directory to find which migration said it.
      throw new Error(`${folder}/${file}: ${err.message}`);
    }
    await conn.query('INSERT INTO schema_migrations (filename) VALUES (?)', [file]);
    appliedNow += 1;
    appliedNowList.push(file);
    log(`[migrate] applied ${file}`);
  }

  // A row here is a migration this database ran that the folders no longer hold. Nothing re-runs
  // it, so the run is not stopped, but silence would hide a rename - the one mistake that would
  // apply a migration twice.
  const orphans = appliedButMissing(applied, plan);
  if (orphans.length) {
    log(`[migrate] warning: ${orphans.length} recorded migration(s) have no file in the manifest: ${orphans.join(', ')}`);
  }
  if (appliedNow === 0) {
    /* The boot path's whole output when there is nothing to do: one line, and it says the count so
       a reader can see the ledger is the whole plan rather than assume the check did not run. */
    log(`[migrate] schema up to date: ${plan.length} migration(s) recorded, nothing to apply`);
  } else {
    log(`[migrate] applied ${appliedNow} migration(s): ${appliedNowList.join(', ')}`);
  }

  if (!quiet) {
    const [rows] = await conn.query(
      'SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE() ORDER BY table_name'
    );
    log(`[migrate] schema ready: ${rows.length} tables -> ${rows.map((r) => r.t).join(', ')}`);
  }
  await conn.end();
  return { applied: appliedNowList, recorded: plan.length - appliedNow, total: plan.length };
}

async function main() {
  const drop = process.argv.includes('--drop');
  if (drop) await confirmDropOrExit();
  const result = await runMigrations({ drop });
  /* The registry repair is a CLI concern, not a boot concern: it REWRITES files under the app tree
     (frontend/data, database/registry, database/mongodb), which a server started from a read-only
     image cannot do, and which the schema does not need. It stays where it was, after the schema is
     up to date. */
  // The registry copy can carry a key its producer stopped writing (the provider pass used to
  // put certificate: "" on every record). Repair it here, before anything compares the copies:
  // the nightly's guard runs after this step, and running it again removes nothing.
  //
  // The repair REWRITES three files under the app directory (frontend/data and database/registry,
  // database/mongodb), so it cannot run where the app tree is mounted read-only - which is how the
  // migrate Job runs. There it is also unnecessary: CI fails when a copy drifts, so the image's
  // copies are already repaired. A deployment says so with HYT_SKIP_REGISTRY_REPAIR=1 rather than
  // discovering it as an EROFS crash on the one run that had something to repair.
  if (skipRegistryRepair()) {
    /* A skip that says nothing is how a deployment serving stale catalogue data looks exactly like a
       clean one. So the drift is still detected, named file by file, and the Job fails when there is
       any: every one of those copies is either served by the site or read by the seed, so a deploy on
       them would serve a catalogue its producer stopped writing. */
    const drift = registryDrift();
    if (drift.total === 0) {
      console.log('[migrate] registry repair skipped (HYT_SKIP_REGISTRY_REPAIR): this tree is read-only, and the copies carry no invented key');
    } else {
      console.error(`[migrate] registry repair skipped (HYT_SKIP_REGISTRY_REPAIR) and ${drift.total} invented certificate key(s) remain in: ${drift.files.join(', ')}`);
      console.error('[migrate] this container cannot write the app tree. Those copies are served by the site or read by the seed, so a deploy on them would serve a catalogue its producer stopped writing. Failing the Job instead.');
      process.exit(1);
    }
  } else {
    repairRegistry();
  }
  return result;
}

/* A person who has just cloned this repository and typed `npm run migrate` may have no MySQL, or a
   MySQL on the other port of the two a local checkout can mean. What they get otherwise is a socket
   error that names no alternative, so the last thing printed asks the other port and says which
   value in .env points at it. A failure that is not a missing server says nothing extra. */
async function printNoDatabaseHint(err) {
  const code = String((err && err.code) || '');
  const message = String((err && err.message) || '');
  const looksLikeNoServer = ['ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'EHOSTUNREACH', 'EAI_AGAIN'].includes(code)
    || /ECONNREFUSED|connect ETIMEDOUT|getaddrinfo/.test(message);
  if (!looksLikeNoServer) return;
  console.error('[migrate] The database is not running.');
  const lines = await describeMissing({
    database: 'mysql',
    host: env.mysql.host,
    port: env.mysql.port,
    databaseName: env.mysql.database,
  });
  for (const line of lines) console.error(`[migrate] ${line}`);
  console.error('[migrate] The compose stack runs this migration itself on first boot, so this command is not needed inside it.');
  console.error('[migrate] Lite mode runs the whole app from the shipped dataset with no database at all: npm run start:lite');
}

if (require.main === module) {
  main().catch(async (err) => {
    console.error('[migrate] failed:', err.message);
    await printNoDatabaseHint(err);
    process.exit(1);
  });
}

module.exports = { runMigrations, splitSchemaObjects, loadPlan, appliedButMissing, SQL_ROOT, MANIFEST_FILE, skipRegistryRepair, registryDrift, dropTarget, dropConfirmation, confirmDropOrExit };
