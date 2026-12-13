'use strict';
/**
 * Applies the migrations database/sql/manifest.json lists, in the order it lists them, once each,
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
 * database/sql/README.md.
 *
 *   node backend/db/migrate.js          -- apply what the manifest lists and the database has not seen
 *   node backend/db/migrate.js --drop   -- drop every table and view, then apply all of it
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const env = require('../config/env');
const { main: repairRegistry } = require('../../scripts/ci/repair-registry-certificate');

// The order lives in database/sql/manifest.json and the checks on it live in migration-plan.js,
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

async function main() {
  const drop = process.argv.includes('--drop');
  const plan = loadPlan();
  const conn = await mysql.createConnection({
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
    console.log(`[migrate] dropped ${tables.length} table(s) and ${views.length} view(s)`);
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

  console.log(`[migrate] plan: ${plan.length} migration(s) from database/sql/${MANIFEST_FILE}, folders ${[...new Set(plan.map((p) => p.folder))].join(', ')}`);
  let appliedNow = 0;
  for (const { folder, file, path: filePath } of plan) {
    if (applied.has(file)) {
      console.log(`[migrate] skip ${file} (already applied)`);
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
    console.log(`[migrate] applied ${file}`);
  }

  // A row here is a migration this database ran that the folders no longer hold. Nothing re-runs
  // it, so the run is not stopped, but silence would hide a rename - the one mistake that would
  // apply a migration twice.
  const orphans = appliedButMissing(applied, plan);
  if (orphans.length) {
    console.log(`[migrate] warning: ${orphans.length} recorded migration(s) have no file in the manifest: ${orphans.join(', ')}`);
  }
  console.log(`[migrate] ${appliedNow} applied, ${plan.length - appliedNow} already recorded`);

  const [rows] = await conn.query(
    'SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE() ORDER BY table_name'
  );
  console.log(`[migrate] schema ready: ${rows.length} tables -> ${rows.map((r) => r.t).join(', ')}`);
  await conn.end();
  // The registry copy can carry a key its producer stopped writing (the provider pass used to
  // put certificate: "" on every record). Repair it here, before anything compares the copies:
  // the nightly's guard runs after this step, and running it again removes nothing.
  //
  // The repair REWRITES three files under the app directory (frontend/data and database/registry,
  // database/nosql), so it cannot run where the app tree is mounted read-only - which is how the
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
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[migrate] failed:', err.message);
    process.exit(1);
  });
}

module.exports = { splitSchemaObjects, loadPlan, appliedButMissing, SQL_ROOT, MANIFEST_FILE, skipRegistryRepair, registryDrift };
