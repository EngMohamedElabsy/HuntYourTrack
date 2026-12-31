'use strict';
/**
 * What `npm start` does on a machine with no database on it.
 *
 * WHY. `npm start` used to wait its boot window and then exit when MySQL did not answer. That is
 * honest on a server and useless on a laptop: a person who cloned the repository to look at the
 * product got a refusal that told them to install two databases first, while the checkout ships a
 * dataset that runs and a login the README names. So the empty machine now boots in lite mode.
 *
 * Two cases, and the difference between them is the whole design:
 *
 *   nothing listening at all      -> boot on the shipped dataset, loudly, and health says fallback
 *   either server answers         -> the old refusal stands, and nothing falls back
 *
 * The second case is why the boot checks both ports rather than trusting the probe's reason: the
 * probe stops at the first database that fails, so a stopped MongoDB next to a running MySQL looked
 * exactly like an empty machine, and the first version of this change quietly served the shipped
 * dataset on a laptop whose database was merely half up.
 *
 * These start the real process, because the decision lives in start() and nowhere else.
 */
const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const ROOT = path.join(__dirname, '..', '..');

/** A port nothing is listening on: bind it, read the number, close it. */
function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

/** Something that answers a TCP connect and is not a database, for the second case. */
function silentListener() {
  return new Promise((resolve, reject) => {
    const listener = net.createServer((socket) => socket.on('error', () => {}));
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', () => resolve(listener));
  });
}

function get(port, urlPath) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: urlPath, timeout: 4000 }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.once('timeout', () => req.destroy(new Error('the health route did not answer')));
    req.once('error', reject);
  });
}

/**
 * Run backend/server.js the way `npm start` does, with no .env read from disk (dotenv loads one if
 * it exists, and a developer's own .env must not decide what this test sees), and collect what it
 * says until it either listens or exits.
 */
function boot(env) {
  const child = spawn(process.execPath, ['backend/server.js'], {
    cwd: ROOT,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      /* A fresh clone has no .env; these tests must not pick up the one on the machine running them.
         dotenv only fills in names that are absent, so an empty value keeps it out of the way. */
      DATABASE_MODE: '',
      NODE_ENV: 'development',
      BOOT_DB_WAIT_MS: '0',
      LITE_STATE_FILE: path.join(os.tmpdir(), `hyt-boot-fallback-${process.pid}-${Math.random().toString(16).slice(2)}.json`),
      ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  const exited = new Promise((resolve) => {
    child.once('exit', (code) => resolve({ code }));
  });
  const stop = () => { if (child.exitCode === null) child.kill('SIGKILL'); };
  return { child, exited, stop, said: () => output };
}

async function waitForHealth(port, said, deadlineMs = 25000) {
  const until = Date.now() + deadlineMs;
  for (;;) {
    try {
      const res = await get(port, '/api/v1/health');
      if (res.status === 200) return JSON.parse(res.body);
    } catch (err) {
      /* not listening yet */
    }
    if (Date.now() > until) throw new Error(`the server never answered on ${port}. It said:\n${said()}`);
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
}

test('an empty machine boots on the shipped dataset, and says so in the log and on health', async () => {
  const [appPort, mysqlPort, mongoPort] = [await freePort(), await freePort(), await freePort()];
  const server = boot({
    HOST: '127.0.0.1',
    PORT: String(appPort),
    /* Nothing is listening on either: this is the machine with no database installed. */
    MYSQL_HOST: '127.0.0.1',
    MYSQL_PORT: String(mysqlPort),
    MONGO_URI: `mongodb://127.0.0.1:${mongoPort}/huntyourtrack_catalog`,
  });
  try {
    const health = await waitForHealth(appPort, server.said);
    const said = server.said();
    assert.equal(health.mode, 'lite', 'the empty machine serves the shipped dataset');
    assert.equal(health.fallback, true, 'and health says it is a fallback, not a choice');
    assert.match(String(health.fallbackReason), /unreachable|ECONNREFUSED/i, 'the reason names what did not answer');
    assert.match(said, /falling back to the shipped dataset/, 'the log says it fell back');
    assert.match(said, /nothing written here reaches a database/, 'and says what that costs');
    assert.match(said, /lite — no MySQL, no MongoDB, no Docker needed/, 'and prints the lite line a reader knows');
  } finally {
    server.stop();
    await server.exited;
  }
});

test('a machine where either database answers keeps the refusal, and does not fall back', async () => {
  const [appPort, mysqlPort] = [await freePort(), await freePort()];
  /* MongoDB answers a connect; MySQL does not. The probe stops at MySQL and calls it unreachable,
     which is the shape an empty machine has too - and it must not be read as one. */
  const mongo = await silentListener();
  const { port: mongoPort } = mongo.address();
  const server = boot({
    HOST: '127.0.0.1',
    PORT: String(appPort),
    MYSQL_HOST: '127.0.0.1',
    MYSQL_PORT: String(mysqlPort),
    MONGO_URI: `mongodb://127.0.0.1:${mongoPort}/huntyourtrack_catalog`,
  });
  try {
    const result = await server.exited;
    const said = server.said();
    assert.equal(result.code, 1, `the process must stop rather than serve the dataset. It said:\n${said}`);
    assert.doesNotMatch(said, /falling back to the shipped dataset/, 'nothing fell back');
    assert.match(said, /MySQL is not reachable|MySQL failed|not reachable/i, 'and the refusal names the database that did not answer');
  } finally {
    server.stop();
    mongo.close();
  }
});
