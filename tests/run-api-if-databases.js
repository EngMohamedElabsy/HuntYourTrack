'use strict';
/**
 * The suites below need MySQL and MongoDB - the modular API check included, which asserts a health
 * check answers 200. `npm test` has to stay green on a machine that has neither, so this runner
 * checks both ports first: when they answer it runs the suite, and when they do not it says so in
 * one line instead of failing a build for a missing service.
 *
 * SEPARATION, NOT CLEANUP. The suites create accounts and threads and delete what they remember, so
 * a killed run leaves residue. Where that residue lands is decided here and nowhere else: this
 * runner sets MYSQL_DB and MONGO_DB to the suite's own databases (tests/support/disposable-database.js)
 * before backend/config/env.js is required, so a .env written for the demo cannot pull the suite back
 * onto the demo's names. The demo's two names are refused outright and no variable unlocks them.
 *
 * The suite's databases are not created here. When they are missing the run says so, prints the one
 * command that creates, migrates and fills them, and exits 0 - `npm test` stays green on a machine
 * that has never run the database suite, which is the property it had before.
 */
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { resolveFrom, verdict, SUITE_DATABASES } = require('./support/disposable-database');

// Before anything requires backend/config/env.js, which reads MYSQL_DB and MONGO_DB once at load:
// the suite's own names, unless the person running it named databases for this run.
const resolved = resolveFrom(process.env);
process.env.MYSQL_DB = resolved.mysql;
process.env.MONGO_DB = resolved.mongo;
delete process.env.MONGO_DB_NAME;

function portOf(uri, fallback) {
  const match = String(uri || '').match(/:(\d+)/);
  return match ? Number(match[1]) : fallback;
}

const targets = [
  { name: 'MySQL', host: process.env.MYSQL_HOST || '127.0.0.1', port: Number(process.env.MYSQL_PORT || 3306) },
  { name: 'MongoDB', host: '127.0.0.1', port: portOf(process.env.MONGO_URI, 27017) },
];

function reachable({ host, port }) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const finish = (ok) => { socket.destroy(); resolve(ok); };
    socket.setTimeout(1500);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

(async () => {
  const missing = [];
  for (const target of targets) {
    if (!(await reachable(target))) missing.push(`${target.name} on ${target.host}:${target.port}`);
  }
  if (missing.length) {
    console.log(`[api tests] skipped: ${missing.join(', ')} not reachable. Start the databases and run npm test again for the database-backed suite.`);
    return;
  }
  // The names the suites will read. Resolved above from the process environment, so they are the
  // same names every child inherits, and .env cannot change them.
  const names = { mysql: process.env.MYSQL_DB, mongo: process.env.MONGO_DB };
  console.log(`[api tests] databases: MySQL ${names.mysql}, MongoDB ${names.mongo}`);
  const allowed = verdict(names, process.env);
  if (!allowed.ok) {
    console.error(allowed.why);
    process.exit(1);
  }

  // The suite's own MySQL database has to exist before any of it can run. It is not created here:
  // creating a database needs a grant the app user does not have everywhere, and a runner that
  // silently created one would hide the setup from the person who has to do it.
  //
  // The question is asked on a connection with no database selected, because connecting to a
  // database that does not exist is itself the error this check is looking for.
  let schemaMissing = null;
  try {
    const env = require('../backend/config/env');
    const mysql2 = require('mysql2/promise');
    const connection = await mysql2.createConnection({
      host: env.mysql.host, port: env.mysql.port, user: env.mysql.user, password: env.mysql.password,
    });
    try {
      const [rows] = await connection.query('SELECT SCHEMA_NAME AS name FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?', [names.mysql]);
      if (!rows.length) schemaMissing = names.mysql;
    } finally {
      await connection.end().catch(() => {});
    }
  } catch (err) {
    console.error(`REFUSED: the database suite cannot read the database list on ${process.env.MYSQL_HOST || '127.0.0.1'}:${process.env.MYSQL_PORT || 3306} (${String(err.message).split('\n')[0]}).`);
    process.exit(1);
  }
  if (schemaMissing) {
    console.log(`[api tests] skipped: the suite's own MySQL database "${schemaMissing}" does not exist yet, so there is nothing to run against. `
      + 'Create, migrate and fill it with one command:\n\n    node scripts/local/test-databases.js --seed\n\nthen run npm test again. '
      + 'It writes only to ' + `"${SUITE_DATABASES.mysql}" and "${SUITE_DATABASES.mongo}", never to the demo's databases.`);
    return;
  }

  // migrate-drop.test.js is here rather than in the Stage 3 list because its end-to-end case
  // needs a real database: it migrates a probe database and resets it twice.
  const suites = ['backend-modular-api.test.js', 'opportunities-db.test.js', 'internships-paging-complete.test.js', 'account-media-db.test.js', 'admin-thread-visibility-db.test.js', 'arabic-name-search-db.test.js', 'api-flows-db.test.js', 'roadmap-latest-db.test.js', 'mongo-db-name.test.js', 'migrate-drop.test.js', 'schema-preflight-db.test.js', 'opportunities-prune.test.js', 'provider-seat-db.test.js', 'legacy-create-db.test.js', 'session-token-db.test.js', 'track-enroll-db.test.js', 'person-page-fields-db.test.js', 'roadmap-skills-person-db.test.js', 'cv-record-db.test.js', 'employer-owner-seat-db.test.js', 'employer-removed-seat-db.test.js', 'employer-invitation-code-db.test.js', 'admin-employer-delete-dialog-db.test.js', 'the-bell-write-rolls-back-db.test.js', 'platform-thread-fold-db.test.js', 'dock-open-pin-close-video-db.test.js', 'dock-closed-panel-db.test.js'].map((file) => {
  /* The suites live in tests/db, and one of them in tests/node; a name alone no longer resolves.
     The folder is found rather than written down, so the next move does not leave this list stale. */
  const folder = ['db', 'node'].map((dir) => path.join(__dirname, dir, file)).find((candidate) => fs.existsSync(candidate));
  return folder || path.join(__dirname, file);
});
  // These suites share one stack. A posting approved in one file must not move
  // another file's count or pagination while it is reading.
  //
  // ONE FILE AT A TIME, AND THE LOG SAYS WHICH. These used to go to a single `node --test` call,
  // which kept them serial but printed one undifferentiated count for twenty-seven files: a log
  // that says "1180 passed" cannot answer "did the bell rollback spec run", and a suite nobody can
  // find in the log is a suite nobody reads. Each file is named before it runs, its own counts
  // follow it, and the exit code is non-zero if any of them failed - so a job step that runs this
  // can fail, which is the only way its green is worth anything.
  let failedFiles = 0;
  for (const file of suites) {
    const name = path.basename(file);
    console.log(`[api tests] running ${name}`);
    const result = spawnSync(process.execPath, ['--test', '--test-force-exit', file], { stdio: 'inherit' });
    const status = result.status === null ? 1 : result.status;
    console.log(`[api tests] ${name}: exit ${status}`);
    if (status !== 0) failedFiles += 1;
  }
  console.log(`[api tests] ${suites.length} file(s) run, ${failedFiles} failed`);
  process.exit(failedFiles === 0 ? 0 : 1);
})();
