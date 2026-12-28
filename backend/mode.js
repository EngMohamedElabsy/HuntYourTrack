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
const { describeMissing, isLocalHost } = require('./db/local-ports');
const { explainDatabaseFailure } = require('./db/explain');
const { investigatePort } = require('./db/port-owner');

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
    /* A person on a fresh clone has no .env, and which port they need depends on which MySQL they
       started: the one installed on the machine, or the one the compose stack publishes. The hint
       asks the other port and names the answer rather than leaving them to guess it; it is printed
       only when the mode was decided by the probe, never when somebody asked for lite on purpose. */
    return {
      mode: 'lite',
      /* Nobody asked for this one: the probe decided it. That difference is the whole point of the
         flag - a deployment that meant to run on its database and silently served the shipped
         dataset instead wrote every sign-up into a file inside a container, and health said ok. */
      fallback: true,
      reason: `MySQL unreachable at ${env.mysql.host}:${env.mysql.port} (${err.code || err.message})`,
      hint: [
        ...(await describeMissing({ database: 'mysql', host: env.mysql.host, port: env.mysql.port })),
        'Copying .env.example is the one-step version of the same thing: cp .env.example .env, then npm start.',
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
 * The host and port inside a mongodb:// URI, so a failure message can name the socket it tried and
 * ask the other one whether it answers. A URI this cannot parse falls back to the driver's default.
 */
function mongoTarget(uri) {
  try {
    const parsed = new URL(String(uri || 'mongodb://127.0.0.1:27017'));
    return { host: parsed.hostname || '127.0.0.1', port: Number(parsed.port || 27017) };
  } catch (err) {
    return { host: '127.0.0.1', port: 27017 };
  }
}

/**
 * Is the stack this build needs actually there? Full mode is the only mode the product runs in, so
 * a missing database is a reason to stop and name the one that is missing, not a reason to serve the
 * shipped dataset: the old behaviour answered 200 on every page while writing to a file inside the
 * container, which is the worst way to be broken. The message names the host and the port so the
 * reader knows which process to start.
 */
/**
 * The port, investigated, when the failure was something that answered and was not the database.
 *
 * The check is only worth running on this machine: on a host somebody else runs, the processes here
 * are not the ones holding that port. When the holder turns out to be this checkout's own server,
 * investigatePort stops it and this returns stopped, which is the caller's cue to look again.
 */
async function lookAtPort(host, port) {
  if (!isLocalHost(host)) return { lines: [], stopped: false };
  try {
    return await investigatePort(port);
  } catch (err) {
    return { lines: [`The port could not be inspected: ${err && err.message ? err.message : err}`], stopped: false };
  }
}

async function probeDatabases(probeMs = Number(process.env.MODE_PROBE_MS || 4000), state = {}) {
  try {
    const { one } = require('./db/mysql');
    await withTimeout(one('SELECT 1 AS ok'), probeMs, 'MySQL');
  } catch (err) {
    /* The driver error is the only thing that knows which of the failures this is, and the two are
       not the same advice: a refused password means a server is running, and a refused socket means
       one is not. explain.js turns the error into the sentence and the change; the other-port probe
       is asked only for the socket case, where a port is the question. */
    const failure = explainDatabaseFailure({ database: 'mysql', error: err, env });
    const hint = failure.kind === 'unreachable'
      ? await describeMissing({ database: 'mysql', host: env.mysql.host, port: env.mysql.port })
      : failure.lines.slice();
    if (failure.kind === 'intercepted') {
      const found = await lookAtPort(env.mysql.host, env.mysql.port);
      if (found.lines.length) hint.push(...found.lines);
      else hint.push(...(failure.advice || []));
      if (found.stopped && !state.mysqlRetried) {
        console.warn(`[mode] port ${env.mysql.port} was held by this checkout's own server${found.pid ? ` (pid ${found.pid})` : ''}; it was stopped, and the connection is being tried again.`);
        return probeDatabases(probeMs, { ...state, mysqlRetried: true });
      }
    }
    return { ok: false, database: 'mysql', kind: failure.kind, reason: failure.headline, hint };
  }
  try {
    /* The pool module is the only thing that knows how to open Mongo, so the probe asks it rather
       than reaching for a client of its own. When it cannot open one it returns null and keeps the
       driver's error, which is the error that says why: a missing driver, a refused password, a
       port with nothing behind it. That error is what the refusal is built from below. */
    const { getMongoDb, lastMongoError } = require('./config/db');
    const db = await withTimeout(getMongoDb(), probeMs, 'MongoDB');
    /* Neither a null nor a client object is proof that a database answered. The connector returns
       null when it could not open a connection, and the driver opens one on the first operation, so
       a probe that stops at the object passes while nothing is listening on that port: full mode
       then starts, logs "mongodb UNREACHABLE", and serves the JSON in database/mongodb instead of the
       collection. That is the silent fallback this file exists to refuse. The ping is the operation
       that forces server selection, so the probe does it. */
    if (!db) throw lastMongoError() || new Error('the connector could not open a connection');
    await withTimeout(db.command({ ping: 1 }), probeMs, 'MongoDB ping');
  } catch (err) {
    const failure = explainDatabaseFailure({ database: 'mongodb', error: err, env });
    const target = mongoTarget(env.mongo && env.mongo.uri);
    const hint = failure.kind === 'unreachable'
      ? await describeMissing({
        database: 'mongodb',
        host: target.host,
        port: target.port,
        databaseName: env.mongo && env.mongo.db,
      })
      : failure.lines.slice();
    if (failure.kind === 'intercepted') {
      const found = await lookAtPort(target.host, target.port);
      if (found.lines.length) hint.push(...found.lines);
      else hint.push(...(failure.advice || []));
      if (found.stopped && !state.mongoRetried) {
        console.warn(`[mode] port ${target.port} was held by this checkout's own server${found.pid ? ` (pid ${found.pid})` : ''}; it was stopped, and the connection is being tried again.`);
        return probeDatabases(probeMs, { ...state, mongoRetried: true });
      }
    }
    return { ok: false, database: 'mongodb', kind: failure.kind, reason: failure.headline, hint };
  }
  return { ok: true };
}

module.exports = { resolveMode, rememberMode, modeInfo, fallbackRefusal, probeDatabases, mongoTarget };
