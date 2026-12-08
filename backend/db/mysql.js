'use strict';
const mysql = require('mysql2/promise');
const env = require('../config/env');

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

async function transaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function health() {
  const started = Date.now();
  const row = await one('SELECT VERSION() AS version, DATABASE() AS db');
  const tables = await one(
    'SELECT COUNT(*) AS c FROM information_schema.tables WHERE table_schema = DATABASE()'
  );
  return {
    connected: true,
    engine: 'mysql',
    version: row.version,
    database: row.db,
    tables: Number(tables.c),
    latencyMs: Date.now() - started,
  };
}

module.exports = { pool, query, queryAll, one, transaction, health, mysql };
