'use strict';
/**
 * Is this database the one this image needs? Run by the container entrypoint after migrate, before
 * the app is allowed to start.
 *
 * `npm run migrate` already applies what the manifest lists, so the useful question here is not
 * "did it run" but "did it finish": a migrate that failed halfway exits non-zero and the entrypoint
 * stops on that, but a database whose ledger is short for any other reason (a volume restored from
 * a backup, a database created by hand, HYT_SKIP_MIGRATE=1 with a job that never ran) would
 * otherwise start an app that answers every catalogue page and 500s on the features whose tables
 * are missing.
 *
 * The comparison is the same one backend/db/migrate.js makes when it decides what to apply: the
 * plan from database/mysql/manifest.json, and the file names recorded in schema_migrations.
 *
 *   node scripts/docker/verify-schema.js      -> 0 when every migration is applied, 1 with the list when not
 */
const mysql = require('mysql2/promise');
const env = require('../../backend/config/env');
const { loadPlan } = require('../../backend/db/migration-plan');

async function main() {
  const plan = loadPlan().map((entry) => entry.file);
  const conn = await mysql.createConnection({
    host: env.mysql.host,
    port: env.mysql.port,
    user: env.mysql.user,
    password: env.mysql.password,
    database: env.mysql.database,
    allowPublicKeyRetrieval: true,
  });
  try {
    let applied;
    try {
      const [rows] = await conn.query('SELECT filename FROM schema_migrations');
      applied = new Set(rows.map((row) => String(row.filename)));
    } catch (err) {
      if (Number(err && err.errno) !== 1146) throw err;
      applied = new Set();
    }
    const missing = plan.filter((file) => !applied.has(file));
    if (missing.length === 0) {
      console.log(`[schema] ${plan.length} of ${plan.length} migrations applied`);
      return 0;
    }
    console.error(`[schema] this database is ${missing.length} migration(s) behind this image:`);
    for (const file of missing) console.error(`[schema]   missing: ${file}`);
    console.error('[schema] the app will not start on a schema it does not match. Run: npm run migrate');
    return 1;
  } finally {
    await conn.end().catch(() => {});
  }
}

if (require.main === module) {
  main().then((code) => process.exit(code)).catch((err) => {
    console.error(`[schema] the ledger could not be read: ${err.code || err.message}`);
    process.exit(1);
  });
}

module.exports = { main };
