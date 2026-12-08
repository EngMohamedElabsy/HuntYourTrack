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

const SQL_ROOT = path.join(__dirname, '..', '..', 'database', 'sql');
const SQL_DIR = path.join(SQL_ROOT, 'core');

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
    const [tables] = await conn.query(
      'SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE()'
    );
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const row of tables) await conn.query(`DROP TABLE IF EXISTS \`${row.t}\``);
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    console.log(`[migrate] dropped ${tables.length} tables`);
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
}

main().catch((err) => {
  console.error('[migrate] failed:', err.message);
  process.exit(1);
});
