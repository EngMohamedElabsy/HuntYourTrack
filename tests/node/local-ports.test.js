'use strict';
/**
 * What a refused database connection says.
 *
 *   node --test tests/local-ports.test.js
 *
 * A local checkout can mean two MySQLs (3306, the default the compose stack publishes, and 3307, where a
 * stack moves when 3306 is taken) and the same pair for MongoDB (27017 and 27018). When the port in .env belongs to the other one, the message has to name
 * the port that answered and the value that points at it, because "connect ECONNREFUSED" on its own
 * sends a person to the wrong half of the docs. The messages are tested with an injected check so this
 * file needs no database and no network.
 */
const test = require('node:test');
const assert = require('node:assert');

const { describeMissing, checkFor, tcpAnswers, isLocalHost, PORTS } = require('../../backend/db/local-ports');

/** A `check` that calls the listed ports a server and everything else nothing. */
function answering(...ports) {
  return async (host, port) => (ports.includes(port) ? 'server' : 'nothing');
}

test('the ports a local checkout can mean are the installed ones and the compose ones', () => {
  assert.deepStrictEqual(PORTS.mysql, { installed: 3306, compose: 3307 });
  assert.deepStrictEqual(PORTS.mongodb, { installed: 27017, compose: 27018 });
});

test('MySQL configured on 3306, with the compose stack answering on 3307', async () => {
  const lines = await describeMissing({ database: 'mysql', host: '127.0.0.1', port: 3306, check: answering(3307) });
  const text = lines.join('\n');
  assert.match(text, /Nothing answered at 127\.0\.0\.1:3306/);
  assert.match(text, /A MySQL server answered on 3307/);
  assert.match(text, /compose stack publishing there/);
  assert.match(text, /MYSQL_PORT=3307/, 'the message names the value to set');
  assert.match(text, /listens on 3306 instead/, 'and the port the other setup uses');
});

test('MySQL configured on 3307, with a MySQL installed on the machine answering on 3306', async () => {
  const lines = await describeMissing({ database: 'mysql', host: '127.0.0.1', port: 3307, check: answering(3306) });
  const text = lines.join('\n');
  assert.match(text, /Nothing answered at 127\.0\.0\.1:3307/);
  assert.match(text, /A MySQL server answered on 3306/);
  assert.match(text, /MYSQL_PORT=3306/);
  assert.match(text, /publishes its own MySQL on 3307/);
});

test('nothing listening anywhere names both ports and the credentials the file also carries', async () => {
  const lines = await describeMissing({ database: 'mysql', host: '127.0.0.1', port: 3306, check: answering() });
  const text = lines.join('\n');
  assert.match(text, /Nothing answered as a MySQL on 3307/);
  assert.match(text, /3306/, 'the installed port is named');
  assert.match(text, /3307/, 'and the compose one');
  assert.match(text, /MYSQL_USER, MYSQL_PASSWORD and MYSQL_DB/);
});

test('a bound port that does not answer as the database is named as a stranger, not as the database', async () => {
  const lines = await describeMissing({
    database: 'mysql',
    host: '127.0.0.1',
    port: 3306,
    check: async (host, port) => (port === 3307 ? 'other' : 'nothing'),
  });
  const text = lines.join('\n');
  assert.match(text, /Something is listening on 3307, but it did not answer as a MySQL/);
  assert.doesNotMatch(text, /A MySQL server answered on 3307/, 'a bound port is not proof of a database');
});

test('a MongoDB failure names a URI, not just a port', async () => {
  const lines = await describeMissing({
    database: 'mongodb',
    host: '127.0.0.1',
    port: 27018,
    databaseName: 'huntyourtrack_catalog',
    check: answering(27017),
  });
  const text = lines.join('\n');
  assert.match(text, /Nothing answered at 127\.0\.0\.1:27018/);
  assert.match(text, /A MongoDB server answered on 27017/);
  assert.match(text, /MONGO_URI=mongodb:\/\/127\.0\.0\.1:27017\/huntyourtrack_catalog/);
});

test('two servers answering is a choice to state, not one to make', async () => {
  const lines = await describeMissing({ database: 'mysql', host: '127.0.0.1', port: 9999, check: answering(3306, 3307) });
  const text = lines.join('\n');
  assert.match(text, /answered on both 3306 and 3307/);
  assert.match(text, /MYSQL_PORT=3306/);
  assert.match(text, /MYSQL_PORT=3307/);
});

test('the default check identifies a database by its answer, and a closed port as nothing', async () => {
  const check = checkFor('mysql');
  assert.strictEqual(await check('127.0.0.1', 1), 'nothing', 'a closed port is not a server and not a stranger');
});

test('a host that is not this machine is never probed', async () => {
  let probes = 0;
  const check = async () => { probes += 1; return 'server'; };
  const lines = await describeMissing({ database: 'mysql', host: 'db.example.com', port: 3306, check });
  const text = lines.join('\n');
  assert.strictEqual(probes, 0, 'nothing was sent to a host this file does not own');
  assert.match(text, /Nothing answered at db\.example\.com:3306/);
  assert.match(text, /not this machine, so the other MySQL port was not probed/);
  assert.doesNotMatch(text, /MYSQL_PORT=3307/, 'and it does not suggest a port it never checked');
  assert.match(text, /MYSQL_HOST and MYSQL_PORT/, 'it names the settings to look at instead');
});

test('a MongoDB on a remote host is not probed either, and its hint names the URI', async () => {
  let probes = 0;
  const check = async () => { probes += 1; return 'nothing'; };
  const lines = await describeMissing({ database: 'mongodb', host: 'mongo.internal', port: 27017, databaseName: 'huntyourtrack_catalog', check });
  const text = lines.join('\n');
  assert.strictEqual(probes, 0);
  assert.match(text, /not this machine, so the other MongoDB port was not probed/);
  assert.match(text, /MONGO_URI/);
  assert.doesNotMatch(text, /27018/);
});

test('only a loopback host counts as this machine', () => {
  for (const host of ['127.0.0.1', 'localhost', 'LOCALHOST', '::1', '[::1]', ' 127.0.0.1 ']) {
    assert.strictEqual(isLocalHost(host), true, host);
  }
  for (const host of ['db.example.com', '10.0.0.5', '192.168.1.20', '127.0.0.2', '0.0.0.0', '', undefined]) {
    assert.strictEqual(isLocalHost(host), false, String(host));
  }
});
