'use strict';
/**
 * A startup log line names a database endpoint, never its credentials.
 *
 *   node --test tests/log-endpoint.test.js
 *
 * MONGO_URI can carry a user, a password and query options, and every shipped configuration builds
 * it that way (.env.example's compose block, docker-compose.yml, the Kubernetes Secret). Three startup
 * lines printed the string as given, and a driver error can quote it too. These tests hold the lines
 * to what the patch promises: host, port and database name only, no userinfo, no query string, no echo
 * of an unparseable value, and no secret reintroduced through a nested error message.
 *
 * Every value here is invented for the test.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { endpointOf, describeEndpoint, passwordOf, safeText } = require('../../backend/lib/log-endpoint');

const FAKE_URI = 'mongodb://appuser:fake-password-123@10.20.30.40:27019/catalog_fake?authSource=admin&tls=true';

test('the endpoint is the host, the port and the database, and nothing else', () => {
  assert.deepStrictEqual(endpointOf(FAKE_URI), { host: '10.20.30.40', port: '27019', database: 'catalog_fake' });
});

test('the log line carries no userinfo and no query string', () => {
  const line = describeEndpoint(FAKE_URI);
  assert.strictEqual(line, '10.20.30.40:27019 (database catalog_fake)');
  assert.ok(!line.includes('appuser'), 'no user');
  assert.ok(!line.includes('fake-password-123'), 'no password');
  assert.ok(!line.includes('authSource'), 'no query');
  assert.ok(!line.includes('mongodb://'), 'not the connection string');
});

test('a value that is not a URI is not echoed back', () => {
  assert.strictEqual(describeEndpoint('this is not a uri'), 'the MongoDB endpoint in MONGO_URI');
  assert.strictEqual(describeEndpoint(''), 'the MongoDB endpoint in MONGO_URI');
  assert.strictEqual(describeEndpoint(undefined), 'the MongoDB endpoint in MONGO_URI');
});

test('a URI without a port or a database still describes what it can', () => {
  assert.strictEqual(describeEndpoint('mongodb://127.0.0.1'), '127.0.0.1');
  assert.strictEqual(describeEndpoint('mongodb://127.0.0.1:27017'), '127.0.0.1:27017');
  assert.strictEqual(describeEndpoint('mongodb://127.0.0.1:27017/db'), '127.0.0.1:27017 (database db)');
});

test('the configured password is found so a message that echoes it can be scrubbed', () => {
  assert.strictEqual(passwordOf(FAKE_URI), 'fake-password-123');
  assert.strictEqual(passwordOf('mongodb://127.0.0.1:27017/db'), '');
  assert.strictEqual(passwordOf('mongodb://user:p@ss:word@host:1/db'), 'p@ss:word');
});

test('a nested driver message cannot reintroduce the credentials', () => {
  const driverMessage = `MongoParseError: Invalid scheme, expected connection string to start with "mongodb://": ${FAKE_URI}`;
  const scrubbed = safeText(driverMessage, [passwordOf(FAKE_URI)]);
  assert.ok(!scrubbed.includes('fake-password-123'), 'the password is gone');
  assert.ok(!scrubbed.includes('appuser:'), 'the userinfo is gone');
  assert.match(scrubbed, /MongoParseError/, 'the reason survives, so the line is still useful');
  assert.match(scrubbed, /10\.20\.30\.40:27019/, 'the endpoint survives');
});

test('a password that appears on its own in a message is scrubbed too', () => {
  assert.strictEqual(safeText('auth failed for fake-password-123', ['fake-password-123']), 'auth failed for ***');
  assert.strictEqual(safeText('nothing to hide', []), 'nothing to hide');
});

test('no startup line prints MONGO_URI or a driver message without going through the helpers', () => {
  const root = path.join(__dirname, '..', '..');
  for (const file of ['backend/server.js', 'backend/mode.js', 'backend/config/db.js']) {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    for (const [index, line] of source.split('\n').entries()) {
      /* A raw interpolation of the URI is the hazard; \${passwordOf(env.mongo.uri)} is not, because it
         yields the password for safeText to remove rather than the string itself. */
      if (line.includes('\${env.mongo.uri}')) {
        assert.fail(`${file}:${index + 1} prints the connection string`);
      }
      if (/console\.(log|warn|error)/.test(line) && /err\.message|err &&/.test(line)) {
        assert.ok(/safeText\(/.test(line), `${file}:${index + 1} prints a driver message unscrubbed`);
      }
    }
  }
});
