'use strict';
/**
 * The suites below need MySQL and MongoDB - the modular API check included, which asserts a health
 * check answers 200. `npm test` has to stay green on a
 * machine that has neither, so this runner checks both ports first: when they
 * answer it runs the suite, and when they do not it says so in one line instead of
 * failing a build for a missing service.
 *
 * It also refuses to write into a database that looks like a real one. The suites create accounts and
 * threads and clean up after themselves, but a killed run leaves residue, and the default names are the
 * ones the demo reads. It runs only when MYSQL_DB and MONGO_DB (or MONGO_DB_NAME) each carry the word
 * test, ci or smoke, or when HYT_ALLOW_TEST_WRITES=1 says the database is meant to be written to.
 * See tests/support/disposable-database.js and the Tests section of README.md.
 */
const net = require('node:net');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { verdict } = require('./support/disposable-database');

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
  // The names the suites will read, resolved the way config/env.js resolves them, .env included.
  // Loud and immediate: one line on stderr and a non-zero exit, before any suite starts.
  let names;
  try {
    const env = require('../backend/config/env');
    names = { mysql: env.mysql.database, mongo: env.mongo.db };
  } catch (err) {
    console.error(`REFUSED: the database suite cannot tell which databases it would write to (${String(err.message).split('\n')[0]}). Set MYSQL_DB and MONGO_DB to throwaway databases, or HYT_ALLOW_TEST_WRITES=1 once that is fixed.`);
    process.exit(1);
  }
  const allowed = verdict(names, process.env);
  if (!allowed.ok) {
    console.error(allowed.why);
    process.exit(1);
  }
  // migrate-drop.test.js is here rather than in the Stage 3 list because its end-to-end case
  // needs a real database: it migrates a probe database and resets it twice.
  const suites = ['backend-modular-api.test.js', 'opportunities-db.test.js', 'internships-paging-complete.test.js', 'account-media-db.test.js', 'admin-thread-visibility-db.test.js', 'arabic-name-search-db.test.js', 'api-flows-db.test.js', 'roadmap-latest-db.test.js', 'mongo-db-name.test.js', 'migrate-drop.test.js', 'schema-preflight-db.test.js', 'opportunities-prune.test.js', 'provider-seat-db.test.js', 'legacy-create-db.test.js', 'session-token-db.test.js', 'track-enroll-db.test.js', 'person-page-fields-db.test.js', 'cv-record-db.test.js'].map((file) => path.join(__dirname, file));
  // These suites share one stack. A posting approved in one file must not move
  // another file's count or pagination while it is reading.
  const result = spawnSync(process.execPath, ['--test', '--test-force-exit', '--test-concurrency=1', ...suites], { stdio: 'inherit' });
  process.exit(result.status === null ? 1 : result.status);
})();
