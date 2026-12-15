'use strict';
/**
 * The database suite cannot write into the demo's databases, and this is what holds that.
 *
 *   node --test tests/test-database-separation.test.js      (and `npm test` runs it)
 *
 * The fault this covers is not a string that looked wrong. Tests and the demo read the same
 * defaults, so a suite run on a machine with the demo stack up wrote into the demo's database, and a
 * crashed run left residue that cleanup could not reach: a thread titled "API test thread" on the
 * admin's message list, and an account nobody created. Cleanup is not the fix; separation is.
 *
 * Four properties, each of which fails loudly:
 *
 *   1. the suite has its own two names, and neither is a demo name;
 *   2. a run with no environment at all resolves to those names, not to the demo's;
 *   3. the demo's names are refused, and no variable unlocks them - HYT_ALLOW_TEST_WRITES included,
 *      because that opt-in is how CI came to write into databases called huntyourtrack;
 *   4. the workflows that run this suite hand it its own names, so nothing in CI relies on that
 *      opt-in either.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { DEMO_DATABASES, SUITE_DATABASES, resolveFrom, verdict, isDemoDatabase, looksDisposable } = require('./support/disposable-database');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

test('the suite has its own databases, and neither is the demo\'s', () => {
  assert.equal(isDemoDatabase(SUITE_DATABASES.mysql), false, `${SUITE_DATABASES.mysql} is a demo name`);
  assert.equal(isDemoDatabase(SUITE_DATABASES.mongo), false, `${SUITE_DATABASES.mongo} is a demo name`);
  assert.ok(looksDisposable(SUITE_DATABASES.mysql), `${SUITE_DATABASES.mysql} must look disposable`);
  assert.ok(looksDisposable(SUITE_DATABASES.mongo), `${SUITE_DATABASES.mongo} must look disposable`);
  assert.equal(DEMO_DATABASES.mysql, 'huntyourtrack');
  assert.equal(DEMO_DATABASES.mongo, 'huntyourtrack_catalog');
});

test('a run with no environment resolves to the suite\'s own names', () => {
  assert.deepEqual(resolveFrom({}), { mysql: SUITE_DATABASES.mysql, mongo: SUITE_DATABASES.mongo });
  assert.deepEqual(resolveFrom({ MYSQL_DB: '', MONGO_DB: '', MONGO_DB_NAME: '' }), { mysql: SUITE_DATABASES.mysql, mongo: SUITE_DATABASES.mongo });
  // an explicit name for one run is honoured
  assert.deepEqual(resolveFrom({ MYSQL_DB: 'scratch_ci', MONGO_DB: 'scratch_ci' }), { mysql: 'scratch_ci', mongo: 'scratch_ci' });
  // the older Mongo variable still counts, because config/env.js reads it
  assert.deepEqual(resolveFrom({ MONGO_DB_NAME: 'hyt_boot_smoke' }).mongo, 'hyt_boot_smoke');
});

test('the demo\'s names are refused, whatever else the environment says', () => {
  for (const environment of [{}, { HYT_ALLOW_TEST_WRITES: '1' }, { HYT_ALLOW_TEST_WRITES: 'yes' }]) {
    const byMysql = verdict({ mysql: DEMO_DATABASES.mysql, mongo: SUITE_DATABASES.mongo }, environment);
    assert.equal(byMysql.ok, false, `MySQL ${DEMO_DATABASES.mysql} was allowed with ${JSON.stringify(environment)}`);
    assert.match(byMysql.why, /REFUSED/);
    assert.match(byMysql.why, /demo/);
    const byMongo = verdict({ mysql: SUITE_DATABASES.mysql, mongo: DEMO_DATABASES.mongo }, environment);
    assert.equal(byMongo.ok, false, `MongoDB ${DEMO_DATABASES.mongo} was allowed with ${JSON.stringify(environment)}`);
  }
});

test('a disposable name is allowed, and the opt-in still covers a name that is neither', () => {
  assert.equal(verdict({ mysql: SUITE_DATABASES.mysql, mongo: SUITE_DATABASES.mongo }, {}).ok, true);
  assert.equal(verdict({ mysql: 'scratchdb', mongo: 'scratchdb' }, {}).ok, false);
  assert.equal(verdict({ mysql: 'scratchdb', mongo: 'scratchdb' }, { HYT_ALLOW_TEST_WRITES: '1' }).ok, true);
});

test('the runner resolves its names before config/env.js is required, so .env cannot override them', () => {
  const source = read('tests/run-api-if-databases.js');
  const resolveAt = source.indexOf('resolveFrom(process.env)');
  const envRequire = source.indexOf("require('../backend/config/env')");
  assert.ok(resolveAt !== -1, 'the runner no longer resolves its database names');
  assert.ok(envRequire !== -1, 'the runner no longer requires config/env.js');
  assert.ok(resolveAt < envRequire, 'the names must be set before config/env.js reads MYSQL_DB and MONGO_DB, or a demo .env wins');
  assert.match(source, /process\.env\.MYSQL_DB = resolved\.mysql/, 'the runner does not put its resolved MySQL name into the child environment');
  assert.match(source, /process\.env\.MONGO_DB = resolved\.mongo/, 'the runner does not put its resolved MongoDB name into the child environment');
});

test('every workflow that runs the database suite hands it the suite\'s own names', () => {
  const workflows = ['ci.yml', 'stack-smoke.yml'].map((name) => ({ name, text: read(path.join('.github', 'workflows', name)) }));
  for (const { name, text } of workflows) {
    assert.ok(text.includes(SUITE_DATABASES.mysql), `${name} does not name the suite's MySQL database`);
    assert.ok(text.includes(SUITE_DATABASES.mongo), `${name} does not name the suite's MongoDB database`);
    assert.equal(/HYT_ALLOW_TEST_WRITES/.test(text), false, `${name} still opts in to writing a database it named itself`);
    const demoAssignment = new RegExp(`(MYSQL_DB|MYSQL_DATABASE|MONGO_DB|MONGO_DB_NAME)\\s*[:=]\\s*${DEMO_DATABASES.mysql}(_catalog)?\\b`);
    assert.equal(demoAssignment.test(text), false, `${name} still names a demo database in its environment`);
  }
});
