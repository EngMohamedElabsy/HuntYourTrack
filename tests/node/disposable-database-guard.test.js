'use strict';
/*
 * The database suites do not write into a database that could be the one a person demos from.
 *
 * "API test thread" sat at the top of the demo's admin messages list because the suite and the demo
 * read the same default database names and the runner only asked whether the ports answered. These
 * cases hold the rule (tests/support/disposable-database.js) and the runner's refusal: loud, one
 * line, non-zero, before any suite starts.
 */
const test = require('node:test');
const assert = require('node:assert');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { looksDisposable, verdict } = require('../support/disposable-database');

const RUNNER = path.join(__dirname, '..', 'run-api-if-databases.js');

test('a name is disposable when test, ci or smoke stands on its own in it', () => {
  for (const name of ['huntyourtrack_test', 'hyt_boot_smoke', 'ci', 'hyt-ci-run', 'TEST_db', 'smoke.1']) {
    assert.strictEqual(looksDisposable(name), true, name);
  }
  // the demo's own names, and words that merely contain the letters
  for (const name of ['huntyourtrack', 'huntyourtrack_catalog', 'social', 'specific', 'attest', 'contest', '', null, undefined]) {
    assert.strictEqual(looksDisposable(name), false, String(name));
  }
});

test('the demo\'s names are refused whatever the environment says, and other names need a disposable one or the opt-in', () => {
  assert.strictEqual(verdict({ mysql: 'huntyourtrack_test', mongo: 'huntyourtrack_test' }, {}).ok, true);
  const demo = verdict({ mysql: 'huntyourtrack', mongo: 'huntyourtrack_catalog' }, {});
  assert.strictEqual(demo.ok, false);
  // one disposable name does not make the other one safe
  const half = verdict({ mysql: 'huntyourtrack_test', mongo: 'huntyourtrack_catalog' }, {});
  assert.strictEqual(half.ok, false);
  assert.match(half.why, /huntyourtrack_catalog/);
  // the refusal is one line, names the demo database and points at the suite's own
  assert.ok(!/\n/.test(demo.why));
  assert.match(demo.why, /^REFUSED:/);
  assert.match(demo.why, /demo/);
  assert.match(demo.why, /huntyourtrack_test/);
  assert.match(demo.why, /huntyourtrack_test_catalog/);
  // no opt-in unlocks the demo's names, which is the point of separating the names at all
  for (const value of ['1', '0', 'true', 'yes', '']) {
    assert.strictEqual(verdict({ mysql: 'huntyourtrack', mongo: 'huntyourtrack_catalog' }, { HYT_ALLOW_TEST_WRITES: value }).ok, false, value);
    assert.strictEqual(verdict({ mysql: 'huntyourtrack_test', mongo: 'huntyourtrack_catalog' }, { HYT_ALLOW_TEST_WRITES: value }).ok, false, value);
  }
  // the opt-in still covers a name that is neither the demo's nor disposable, and only the literal 1
  assert.strictEqual(verdict({ mysql: 'scratchdb', mongo: 'scratchdb' }, {}).ok, false);
  assert.strictEqual(verdict({ mysql: 'scratchdb', mongo: 'scratchdb' }, { HYT_ALLOW_TEST_WRITES: '1' }).ok, true);
  for (const value of ['0', 'true', 'yes', '']) {
    assert.strictEqual(verdict({ mysql: 'scratchdb', mongo: 'scratchdb' }, { HYT_ALLOW_TEST_WRITES: value }).ok, false, value);
  }
});

test('the runner stops with one REFUSED line when databases answer under the demo names', async () => {
  // two listeners stand in for MySQL and MongoDB: the runner only checks that the ports answer
  const servers = await Promise.all([0, 0].map((_, i) => new Promise((resolve) => {
    const server = net.createServer((socket) => socket.destroy());
    server.listen(0, '127.0.0.1', () => resolve(server));
  })));
  try {
    const [mysqlPort, mongoPort] = servers.map((server) => server.address().port);
    const env = { ...process.env, MYSQL_HOST: '127.0.0.1', MYSQL_PORT: String(mysqlPort), MONGO_URI: `mongodb://127.0.0.1:${mongoPort}`,
      MYSQL_DB: 'huntyourtrack', MONGO_DB: 'huntyourtrack_catalog', NODE_ENV: 'test' };
    delete env.HYT_ALLOW_TEST_WRITES;
    delete env.MONGO_DB_NAME;
    const child = spawn(process.execPath, [RUNNER], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.stderr.on('data', (chunk) => { err += chunk; });
    const code = await new Promise((resolve) => child.on('close', resolve));
    assert.strictEqual(code, 1, `exit code, stderr: ${err}`);
    assert.strictEqual(err.trim().split('\n').length, 1, `one line on stderr, got: ${err}`);
    assert.match(err, /^REFUSED:/);
    assert.match(err, /demo/);
    assert.match(err, /huntyourtrack_test/);
    assert.ok(!/# tests|# pass|ok \d/.test(out), 'no suite started');
  } finally {
    for (const server of servers) server.close();
  }
});
