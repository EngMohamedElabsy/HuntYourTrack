'use strict';
/**
 * Create, migrate and (with --seed) fill the database suite's own databases.
 *
 *   node scripts/local/test-databases.js            # create + migrate
 *   node scripts/local/test-databases.js --seed     # and fill it from the registry, as CI does
 *
 * Why this exists: the database suite writes accounts, threads and saves, and its runner refuses to
 * write into the demo's databases (tests/support/disposable-database.js). That leaves a person with
 * a demo stack up and no database to run the suite against. This is the one command that makes
 * theirs: MySQL "huntyourtrack_test" and MongoDB "huntyourtrack_test_catalog", which are the names
 * the suite uses when MYSQL_DB and MONGO_DB are unset.
 *
 * It connects with the credentials the app uses (MYSQL_HOST, MYSQL_PORT, MYSQL_USER, MYSQL_PASSWORD,
 * MONGO_URI), creates the MySQL database if it is missing, runs the same migrator `npm run migrate`
 * runs, and with --seed runs `npm run seed`'s seeder. It refuses to touch the demo's two names, so
 * pointing it at them cannot fill the database a person demos from.
 */
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const mysql = require('mysql2/promise');
const { SUITE_DATABASES, isDemoDatabase } = require('../../tests/support/disposable-database');
const { isLoopback } = require('./loopback');

const ROOT = path.join(__dirname, '..', '..');
const seed = process.argv.includes('--seed');

function fail(message) {
  console.error(message);
  process.exit(1);
}

(async () => {
  const host = process.env.MYSQL_HOST || '127.0.0.1';
  const port = Number(process.env.MYSQL_PORT || 3306);
  const user = process.env.MYSQL_USER || '';
  const password = process.env.MYSQL_PASSWORD || '';
  const database = SUITE_DATABASES.mysql;

  if (isDemoDatabase(database)) fail(`REFUSED: ${database} is the demo's own database.`);

  let connection;
  try {
    /* MySQL 8 defaults to caching_sha2_password, and retrieving the server's public key over a plain
       connection lets anyone on the path substitute their own and recover the password. That is why
       it is enabled only for a server on this machine: a laptop's own install is the case this script
       exists for, and a remote host is not. Without it, this script could not connect where the app's
       own pool could (backend/db/mysql.js). */
    connection = await mysql.createConnection({
      host,
      port,
      user,
      password,
      multipleStatements: false,
      allowPublicKeyRetrieval: isLoopback(host),
    });
  } catch (err) {
    fail(`Cannot reach MySQL at ${host}:${port} as "${user}": ${err.message}\n`
      + 'Start the database (docker compose up -d mysql, or your local server) and run this again.');
  }
  try {
    await connection.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4`);
    console.log(`[test databases] MySQL "${database}" exists`);
  } catch (err) {
    fail(`MySQL refused to create "${database}" as "${user}": ${err.message}\n`
      + `Someone with the rights can do it once:\n\n    CREATE DATABASE ${database} CHARACTER SET utf8mb4;\n    GRANT ALL ON ${database}.* TO '${user}'@'%';\n`);
  } finally {
    await connection.end().catch(() => {});
  }

  const env = {
    ...process.env,
    MYSQL_DB: SUITE_DATABASES.mysql,
    MONGO_DB: SUITE_DATABASES.mongo,
  };
  delete env.MONGO_DB_NAME;

  const migrate = spawnSync(process.execPath, [path.join(ROOT, 'backend', 'db', 'migrate.js')], { cwd: ROOT, env, stdio: 'inherit' });
  if (migrate.status !== 0) fail('[test databases] the migrator failed; nothing else was run.');

  if (seed) {
    const seeded = spawnSync(process.execPath, [path.join(ROOT, 'backend', 'seed', 'seed.js')], { cwd: ROOT, env, stdio: 'inherit' });
    if (seeded.status !== 0) fail('[test databases] the seeder failed.');
  }

  console.log(`[test databases] ready: MySQL "${SUITE_DATABASES.mysql}", MongoDB "${SUITE_DATABASES.mongo}"${seed ? ' (seeded)' : ' (not seeded: pass --seed if the suite needs catalogue data)'}`);
})();
