'use strict';
/**
 * Run the database-backed suites the way CI's Data Path job runs them: against the suite's own two
 * databases, never the demo's.
 *
 * Why this is a script rather than one more line in the workflow: the walk hands every command the
 * server's environment, which names the demo's databases, and on a machine with a second MongoDB it
 * carries a URI on a port that is not 27017. The suite refuses the demo's names outright (that
 * refusal is an exit 1, not a skip), and the port has to be carried over rather than assumed, so the
 * names are set here and the URI keeps the host and port the server was given.
 *
 * The two databases have to exist before this runs. When they do not, tests/run-api-if-databases.js
 * prints the one command that creates, migrates and fills them
 * (node scripts/local/test-databases.js --seed) and this exits 0, the same way the node suite skips
 * on a machine with no database at all.
 */
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { SUITE_DATABASES } = require('../../tests/support/disposable-database');

const ROOT = path.join(__dirname, '..', '..');

/** the URI the server was given, with the suite's database name in place of whatever it named */
function suiteUri(uri, database) {
  const base = String(uri || 'mongodb://127.0.0.1:27017').trim().replace(/\/+$/, '');
  const withoutDatabase = base.replace(/\/[^/]*$/, '');
  return `${withoutDatabase}/${database}`;
}

const env = Object.assign({}, process.env, {
  MYSQL_DB: SUITE_DATABASES.mysql,
  MONGO_DB: SUITE_DATABASES.mongo,
  MONGO_URI: suiteUri(process.env.MONGO_URI, SUITE_DATABASES.mongo),
});
delete env.MONGO_DB_NAME;

const result = spawnSync(process.execPath, [path.join(ROOT, 'tests', 'run-api-if-databases.js')], {
  cwd: ROOT,
  env,
  stdio: 'inherit',
});
process.exit(result.status === null ? 1 : result.status);
