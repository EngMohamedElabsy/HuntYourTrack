'use strict';
/**
 * Applies every .sql file in database/sql in filename order, once each, then the
 * core migrations in database/sql/core. The top-level files are the original
 * schema (users, roles, opportunity_applications, ...): the legacy routers mounted
 * by backend/routes/legacy.bridge.js query those tables, so a full-mode install
 * needs them too. Every statement in them is CREATE TABLE IF NOT EXISTS and none of
 * the names collide with the core tables. Applied filenames are recorded in
 * schema_migrations.
 *
 *   node src/db/migrate.js          -- apply pending migrations
 *   node src/db/migrate.js --drop   -- drop all tables, then apply everything
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const env = require('../config/env');
const { main: repairRegistry } = require('../../scripts/ci/repair-registry-certificate');

const SQL_ROOT = path.join(__dirname, '..', '..', 'database', 'sql');
const SQL_DIR = path.join(SQL_ROOT, 'core');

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

async function main() {
  const drop = process.argv.includes('--drop');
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

  const scan = (dir) => fs.readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((file) => ({ file, dir }));
  const files = [...scan(SQL_ROOT), ...scan(SQL_DIR)];
  for (const { file, dir } of files) {
    if (applied.has(file)) {
      console.log(`[migrate] skip ${file} (already applied)`);
      continue;
    }
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    await conn.query(sql);
    await conn.query('INSERT INTO schema_migrations (filename) VALUES (?)', [file]);
    console.log(`[migrate] applied ${file}`);
  }

  const [rows] = await conn.query(
    'SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE() ORDER BY table_name'
  );
  console.log(`[migrate] schema ready: ${rows.length} tables -> ${rows.map((r) => r.t).join(', ')}`);
  await conn.end();
  // The registry copy can carry a key its producer stopped writing (the provider pass used to
  // put certificate: "" on every record). Repair it here, before anything compares the copies:
  // the nightly's guard runs after this step, and running it again removes nothing.
  repairRegistry();
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[migrate] failed:', err.message);
    process.exit(1);
  });
}

module.exports = { splitSchemaObjects };
