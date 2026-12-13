'use strict';
/**
 * Which data layer this process serves.
 *
 *   DATABASE_MODE=full  (default) always the MySQL + MongoDB stack; a missing database
 *                       is a reason to stop and name it, never to serve the dataset instead
 *   DATABASE_MODE=lite  always the file-backed dataset, on purpose
 *
 * There is no third value. A value that is neither full nor lite reaches the probe below, which
 * asks MySQL and serves the shipped dataset when it does not answer; in production that fallback
 * refuses to start instead. Nothing should set such a value, and nothing documents one.
 *
 * The API paths and the response bodies are the same in both modes, so the
 * frontend needs no configuration either way.
 */
const env = require('./config/env');

function withTimeout(promise, ms, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(Object.assign(new Error(`${label} did not answer within ${ms}ms`), { code: 'ETIMEOUT' }));
    }, ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (err) => { clearTimeout(timer); reject(err); }
    );
  });
}

async function resolveMode(configured = env.databaseMode) {
  const wanted = String(configured || '').trim().toLowerCase();
  if (wanted === 'lite') return { mode: 'lite', fallback: false, reason: 'DATABASE_MODE=lite' };
  if (wanted === 'full') return { mode: 'full', fallback: false, reason: 'DATABASE_MODE=full' };

  const probeMs = Number(process.env.MODE_PROBE_MS || 4000);
  try {
    const { one } = require('./db/mysql');
    await withTimeout(one('SELECT 1 AS ok'), probeMs, 'MySQL');
    return { mode: 'full', fallback: false, reason: `MySQL answered at ${env.mysql.host}:${env.mysql.port}` };
  } catch (err) {
    /* A person on a fresh clone has no .env, so the probe looks at 3306 while this repository's own
       stack publishes MySQL on 3307, and the only thing they see is "unreachable". The hint names
       the fix rather than leaving them to guess it; it is printed only when the mode was decided
       by the probe, never when somebody asked for lite on purpose. */
    return {
      mode: 'lite',
      /* Nobody asked for this one: the probe decided it. That difference is the whole point of the
         flag - a deployment that meant to run on its database and silently served the shipped
         dataset instead wrote every sign-up into a file inside a container, and health said ok. */
      fallback: true,
      reason: `MySQL unreachable at ${env.mysql.host}:${env.mysql.port} (${err.code || err.message})`,
      hint: [
        'If you meant to run the full stack: this repository publishes MySQL on 3307, not 3306.',
        '.env.example already carries the right values — copy it and start again:',
        '  cp .env.example .env   then   npm start',
      ],
    };
  }
}

/** What this process decided, for the health surface to report. Set once, at start-up. */
let resolved = null;

function rememberMode(info) {
  resolved = {
    mode: info && info.mode ? String(info.mode) : null,
    fallback: Boolean(info && info.fallback),
    reason: (info && info.reason) ? String(info.reason) : '',
  };
  return resolved;
}

function modeInfo() {
  return resolved || { mode: null, fallback: false, reason: '' };
}

/**
 * The one case that has to stop instead of starting: production, and nobody asked for the shipped
 * dataset, and the probe fell back to it anyway. A container that serves lite in production looks
 * healthy from every angle - 200 on /health, pages render, sign-in works - and keeps every write in
 * a file that the next restart throws away. Refusing to start is the only answer that cannot be
 * mistaken for a working deployment; the message names both ways out.
 */
function fallbackRefusal(info) {
  if (!info || !info.fallback) return null;
  return [
    'refusing to start in production on the shipped dataset.',
    `DATABASE_MODE was not set to "lite", so the ${info.reason} fallback was a guess, not a choice.`,
    'Set DATABASE_MODE=full and make the database reachable, or set DATABASE_MODE=lite to serve the',
    'shipped dataset on purpose - it keeps its state in a file inside this container.',
  ].join(' ');
}

/**
 * Is the stack this build needs actually there? Full mode is the only mode the product runs in, so
 * a missing database is a reason to stop and name the one that is missing, not a reason to serve the
 * shipped dataset: the old behaviour answered 200 on every page while writing to a file inside the
 * container, which is the worst way to be broken. The message names the host and the port so the
 * reader knows which process to start.
 */
async function probeDatabases(probeMs = Number(process.env.MODE_PROBE_MS || 4000)) {
  try {
    const { one } = require('./db/mysql');
    await withTimeout(one('SELECT 1 AS ok'), probeMs, 'MySQL');
  } catch (err) {
    return {
      ok: false,
      database: 'mysql',
      reason: `MySQL is not reachable at ${env.mysql.host}:${env.mysql.port} (${err.code || err.message})`,
      hint: 'Start MySQL and set MYSQL_HOST, MYSQL_PORT, MYSQL_USER, MYSQL_PASSWORD and MYSQL_DB; .env.example carries the values this repository publishes.',
    };
  }
  try {
    /* The pool module is the only thing that knows how to open Mongo, so the probe asks it rather
       than reaching for a client of its own. A module that cannot be loaded is a bug in this file,
       not a missing database, so it is rethrown instead of being reported as one. */
    const { getMongoDb } = require('./config/db');
    await withTimeout(getMongoDb(), probeMs, 'MongoDB');
  } catch (err) {
    if (err && (err.code === 'MODULE_NOT_FOUND' || /is not a function/.test(String(err.message)))) throw err;
    return {
      ok: false,
      database: 'mongodb',
      reason: `MongoDB is not reachable at ${env.mongo && env.mongo.uri ? env.mongo.uri : 'MONGO_URI'} (${err.code || err.message})`,
      hint: 'Start MongoDB and set MONGO_URI; .env.example carries the value this repository publishes.',
    };
  }
  return { ok: true };
}

module.exports = { resolveMode, rememberMode, modeInfo, fallbackRefusal, probeDatabases };
