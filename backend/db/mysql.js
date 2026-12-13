'use strict';
const mysql = require('mysql2/promise');
const env = require('../config/env');
const { schemaState } = require('./schema-state');

const pool = mysql.createPool({
  host: env.mysql.host,
  port: env.mysql.port,
  user: env.mysql.user,
  password: env.mysql.password,
  database: env.mysql.database,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: 'utf8mb4',
  dateStrings: true,
  timezone: 'Z',
  namedPlaceholders: false,
  // local MySQL 8 users are caching_sha2_password; the socket is loopback only
  allowPublicKeyRetrieval: true,
});

async function query(sql, params = []) {
  const [rows] = await pool.execute(sql, params);
  return rows;
}

async function queryAll(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

async function one(sql, params = []) {
  const rows = await query(sql, params);
  return rows.length ? rows[0] : null;
}

/* A deadlock is the database telling the CLIENT to try again.
 *
 * MySQL picks one of two transactions as the victim, rolls it back, and expects it to be re-run.
 * Nothing here did, so the transaction simply failed: eight simultaneous messages produced five
 * HTTP 500s with "Deadlock found when trying to get lock; try restarting transaction" (errno 1213),
 * and two people replying at the same moment ended with one of them reading "Internal server error"
 * and their message gone from their side. A deadlock is transient by design; a 500 is not.
 *
 * 1213 ER_LOCK_DEADLOCK and 1205 ER_LOCK_WAIT_TIMEOUT are both transient and both retried here.
 * Everything else is thrown untouched, immediately.
 *
 * The retry belongs in this function rather than at each call site: every transaction gets it,
 * including the ones written after this comment, and no caller has to know the database can do this.
 *
 * Why re-running is safe: the failed attempt is fully rolled back BEFORE the loop decides to try
 * again, so the second attempt starts from the state the database restored, never from half of the
 * first. Each attempt takes its own pooled connection and releases it before the backoff, so a
 * retry does not hold a connection while it waits. The body must therefore be safe to run twice,
 * which these are: they read and write inside one transaction and leave nothing behind on rollback.
 *
 * The backoff is short and jittered, because the two transactions that deadlocked each other would
 * otherwise wake at the same instant and do it again. */
const RETRYABLE_DB_ERRORS = new Set([1213, 1205]);
const RETRY_ATTEMPTS = 3;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isRetryableDbError(err) {
  return !!err && RETRYABLE_DB_ERRORS.has(Number(err.errno));
}

async function transaction(fn, options = {}) {
  const attempts = Number.isFinite(options.attempts) ? Number(options.attempts) : RETRY_ATTEMPTS;
  const getConnection = options.getConnection || (() => pool.getConnection());
  let lastError = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const conn = await getConnection();
    let result;
    let failure = null;
    try {
      await conn.beginTransaction();
      result = await fn(conn);
      await conn.commit();
    } catch (err) {
      failure = err;
      try { await conn.rollback(); } catch (rollbackErr) { /* released either way; the first error is the one that matters */ }
    } finally {
      conn.release();
    }
    if (!failure) return result;
    lastError = failure;
    if (!isRetryableDbError(failure) || attempt === attempts) throw failure;
    await sleep(10 * attempt + Math.floor(Math.random() * 20));
  }
  throw lastError;
}

async function health() {
  const started = Date.now();
  const row = await one('SELECT VERSION() AS version, DATABASE() AS db');
  const tables = await one(
    'SELECT COUNT(*) AS c FROM information_schema.tables WHERE table_schema = DATABASE()'
  );
  /* The table count says the connection works. It never said the schema is the one this build
   * needs: a database that stopped applying migrations has 41 tables and no message_reactions, and
   * the count above answered exactly the same as a complete one. The ledger is what answers the
   * real question, so it is read here and carried on the health body - the routes that need a
   * missing table otherwise fail one at a time, as scattered 500s (backend/db/schema-state.js). */
  let schema;
  try {
    schema = await schemaState(queryAll);
  } catch (err) {
    schema = {
      ok: false,
      known: false,
      problem: `the migration ledger could not be read: ${err.code || err.message}`,
    };
  }
  return {
    connected: true,
    engine: 'mysql',
    version: row.version,
    database: row.db,
    tables: Number(tables.c),
    schema,
    latencyMs: Date.now() - started,
  };
}

module.exports = { pool, query, queryAll, one, transaction, health, mysql, isRetryableDbError };
