'use strict';
/**
 * What a refused database connection says.
 *
 *   node --test tests/local-ports.test.js
 *
 * A local checkout can mean two MySQLs (3306 installed, 3307 published by the compose stack) and two
 * MongoDBs (27017 and 27018). When the port in .env belongs to the other one, the message has to name
 * the port that answered and the value that points at it, because "connect ECONNREFUSED" on its own
 * sends a person to the wrong half of the docs. The messages are tested with an injected check so this
 * file needs no database and no network.
 */
const test = require('node:test');
const assert = require('node:assert');

const { describeMissing, answers, PORTS } = require('../backend/db/local-ports');

/** A `check` that says yes only for the ports in the list. */
function listening(...ports) {
  return async (host, port) => ports.includes(port);
}

test('the ports a local checkout can mean are the installed ones and the compose ones', () => {
  assert.deepStrictEqual(PORTS.mysql, { installed: 3306, compose: 3307 });
  assert.deepStrictEqual(PORTS.mongodb, { installed: 27017, compose: 27018 });
});

test('MySQL configured on 3306, with the compose stack answering on 3307', async () => {
  const lines = await describeMissing({ database: 'mysql', host: '127.0.0.1', port: 3306, check: listening(3307) });
  const text = lines.join('\n');
  assert.match(text, /Nothing answered at 127\.0\.0\.1:3306/);
  assert.match(text, /Something is listening on 3307/);
  assert.match(text, /compose stack/);
  assert.match(text, /MYSQL_PORT=3307/, 'the message names the value to set');
  assert.match(text, /installed on this machine listens on 3306/, 'and the port the other setup uses');
});

test('MySQL configured on 3307, with a MySQL installed on the machine answering on 3306', async () => {
  const lines = await describeMissing({ database: 'mysql', host: '127.0.0.1', port: 3307, check: listening(3306) });
  const text = lines.join('\n');
  assert.match(text, /Nothing answered at 127\.0\.0\.1:3307/);
  assert.match(text, /Something is listening on 3306/);
  assert.match(text, /MYSQL_PORT=3306/);
  assert.match(text, /compose stack publishes its own MySQL on 3307/);
});

test('nothing listening anywhere names both ports and the credentials the file also carries', async () => {
  const lines = await describeMissing({ database: 'mysql', host: '127.0.0.1', port: 3306, check: listening() });
  const text = lines.join('\n');
  assert.match(text, /Nothing answered on 3307 either/);
  assert.match(text, /3306/, 'the installed port is named');
  assert.match(text, /3307/, 'and the compose one');
  assert.match(text, /MYSQL_USER, MYSQL_PASSWORD and MYSQL_DB/);
});

test('a MongoDB failure names a URI, not just a port', async () => {
  const lines = await describeMissing({
    database: 'mongodb',
    host: '127.0.0.1',
    port: 27018,
    databaseName: 'huntyourtrack_catalog',
    check: listening(27017),
  });
  const text = lines.join('\n');
  assert.match(text, /Nothing answered at 127\.0\.0\.1:27018/);
  assert.match(text, /Something is listening on 27017/);
  assert.match(text, /MONGO_URI=mongodb:\/\/127\.0\.0\.1:27017\/huntyourtrack_catalog/);
});

test('two servers answering is a choice to state, not one to make', async () => {
  const lines = await describeMissing({ database: 'mysql', host: '127.0.0.1', port: 9999, check: listening(3306, 3307) });
  const text = lines.join('\n');
  assert.match(text, /both 3306 and 3307/);
  assert.match(text, /MYSQL_PORT=3306/);
  assert.match(text, /MYSQL_PORT=3307/);
});

test('answers() reports a closed port as false rather than throwing', async () => {
  assert.strictEqual(await answers('127.0.0.1', 1, 400), false);
});
