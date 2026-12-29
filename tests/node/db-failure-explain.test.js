'use strict';
/**
 * What a refused database connection says about why.
 *
 *   node --test tests/db-failure-explain.test.js
 *
 * The errors below are the ones a real server produced: MySQL 8.0.40 answering a wrong password with
 * ER_ACCESS_DENIED_ERROR, and MongoDB 7.0.14 with access control on answering a URI whose account
 * does not exist in that data directory with code 18, and a URI with no credentials with code 13.
 * The point of the file is that the sentence distinguishes them: a refused password means a server
 * is running, and telling the reader to start one is what sent people to restart a database that was
 * up the whole time.
 *
 * No database and no network: every case is an error object and a resolved environment.
 */
const test = require('node:test');
const assert = require('node:assert');

const { explainDatabaseFailure } = require('../../backend/db/explain');

const ENV = {
  mysql: {
    host: '127.0.0.1',
    port: 3306,
    user: 'hyt_app',
    password: 'change-this-app-password',
    database: 'huntyourtrack',
  },
  mongo: {
    uri: 'mongodb://hyt:change-this-mongo-password@127.0.0.1:27017/huntyourtrack_catalog?authSource=admin',
    db: 'huntyourtrack_catalog',
  },
};

const BARE_MONGO = {
  ...ENV,
  mongo: { uri: 'mongodb://127.0.0.1:27017/huntyourtrack_catalog', db: 'huntyourtrack_catalog' },
};

function mysqlError(code, message) {
  return Object.assign(new Error(message || code), { code });
}

function mongoError(code, message) {
  return Object.assign(new Error(message || `code ${code}`), { name: 'MongoServerError', code });
}

test('a refused MySQL password says the server answered, and names the volume that kept the old one', () => {
  const failure = explainDatabaseFailure({
    database: 'mysql',
    error: mysqlError('ER_ACCESS_DENIED_ERROR', "Access denied for user 'hyt_app'@'localhost' (using password: YES)"),
    env: ENV,
  });
  const text = [failure.headline, ...failure.lines].join('\n');
  assert.equal(failure.kind, 'auth');
  assert.match(failure.headline, /MySQL answered at 127\.0\.0\.1:3306\/huntyourtrack/);
  assert.match(failure.headline, /refused the user "hyt_app"/);
  assert.match(failure.headline, /MYSQL_PASSWORD/);
  assert.match(text, /volume keeps the password it was created with/);
  assert.match(text, /ALTER USER 'hyt_app'@'%'/, 'the line that changes the server, not only the file');
  assert.doesNotMatch(text, /not running/i, 'a server answered; saying it is not running is the bug this file guards');
});

test('a MySQL user with no password set is the same refusal', () => {
  const failure = explainDatabaseFailure({
    database: 'mysql',
    error: mysqlError('ER_ACCESS_DENIED_NO_PASSWORD_ERROR', "Access denied for user 'hyt_app'@'localhost' (using password: NO)"),
    env: ENV,
  });
  assert.equal(failure.kind, 'auth');
});

test('a missing database is not a refused password', () => {
  const failure = explainDatabaseFailure({
    database: 'mysql',
    error: mysqlError('ER_BAD_DB_ERROR', "Unknown database 'huntyourtrack'"),
    env: ENV,
  });
  assert.equal(failure.kind, 'database');
  assert.match(failure.headline, /no database named "huntyourtrack"/);
  assert.match(failure.lines.join('\n'), /CREATE DATABASE huntyourtrack/);
});

test('a driver that is not in node_modules says to install, not to start a database', () => {
  const failure = explainDatabaseFailure({
    database: 'mysql',
    error: Object.assign(new Error("Cannot find module 'mysql2/promise'"), { code: 'MODULE_NOT_FOUND' }),
    env: ENV,
  });
  assert.equal(failure.kind, 'driver');
  assert.match(failure.headline, /mysql2 driver cannot be loaded/);
  assert.match(failure.lines.join('\n'), /npm ci/);
});

test('a closed socket is the only failure the caller should ask the other port about', () => {
  const failure = explainDatabaseFailure({
    database: 'mysql',
    error: mysqlError('ECONNREFUSED', 'connect ECONNREFUSED 127.0.0.1:3306'),
    env: ENV,
  });
  assert.equal(failure.kind, 'unreachable');
  assert.deepStrictEqual(failure.lines, []);
});

test('a refused MongoDB account names both causes and the command that tells them apart', () => {
  const failure = explainDatabaseFailure({
    database: 'mongodb',
    error: mongoError(18, 'Authentication failed.'),
    env: ENV,
  });
  const text = [failure.headline, ...failure.lines].join('\n');
  assert.equal(failure.kind, 'auth');
  assert.match(failure.headline, /MongoDB answered at 127\.0\.0\.1:27017 \(database huntyourtrack_catalog\)/);
  assert.match(failure.headline, /refused the credentials in MONGO_URI/);
  assert.match(text, /wrong password and for an account that does not exist/, 'the two causes the one error hides');
  assert.match(text, /system\.users\.countDocuments\(\)/, 'the command that settles which one it is');
  assert.match(text, /createUser/, 'and the way out that keeps the data');
  assert.match(text, /down -v/, 'and the one that does not, named as such');
  assert.doesNotMatch(text, /not running/i);
});

test('a URI with no credentials against a server that wants them says which line to change', () => {
  const failure = explainDatabaseFailure({
    database: 'mongodb',
    error: mongoError(13, 'command listCollections requires authentication'),
    env: BARE_MONGO,
  });
  const text = [failure.headline, ...failure.lines].join('\n');
  assert.equal(failure.kind, 'auth-missing');
  assert.match(failure.headline, /requires authentication, but MONGO_URI carries no credentials/);
  assert.match(text, /authSource=admin/, 'the line the reader has to write carries it');
  assert.match(text, /MONGO_URI=mongodb:\/\/<MONGO_INITDB_ROOT_USERNAME>/, 'and shows the shape');
});

test('an account that exists without the role is not told its password is wrong', () => {
  const failure = explainDatabaseFailure({
    database: 'mongodb',
    error: mongoError(13, 'not authorized on huntyourtrack_catalog to execute command { listCollections: 1 }'),
    env: ENV,
  });
  const text = [failure.headline, ...failure.lines].join('\n');
  assert.equal(failure.kind, 'auth-role');
  assert.match(failure.headline, /accepted the credentials/);
  assert.match(text, /grantRolesToUser/);
});

test('a missing mongodb driver is an install, not a database', () => {
  const failure = explainDatabaseFailure({
    database: 'mongodb',
    error: Object.assign(new Error("Cannot find module 'mongodb'"), { code: 'MODULE_NOT_FOUND' }),
    env: ENV,
  });
  assert.equal(failure.kind, 'driver');
  assert.match(failure.headline, /mongodb driver cannot be loaded/);
});

test('a closed MongoDB socket is unreachable and gets the port question', () => {
  const failure = explainDatabaseFailure({
    database: 'mongodb',
    error: mysqlError('ECONNREFUSED', 'connect ECONNREFUSED 127.0.0.1:27017'),
    env: ENV,
  });
  assert.equal(failure.kind, 'unreachable');
  assert.deepStrictEqual(failure.lines, []);
});

test('a probe that timed out is unreachable, not a credentials answer', () => {
  const failure = explainDatabaseFailure({
    database: 'mongodb',
    error: mysqlError('ETIMEOUT', 'MongoDB did not answer within 4000ms'),
    env: ENV,
  });
  assert.equal(failure.kind, 'unreachable');
});

test('the password in MONGO_URI is never in the message that reports the failure', () => {
  const failure = explainDatabaseFailure({
    database: 'mongodb',
    error: mongoError(18, 'Authentication failed.'),
    env: ENV,
  });
  const text = [failure.headline, ...failure.lines].join('\n');
  assert.doesNotMatch(text, /change-this-mongo-password/);
  assert.match(text, /127\.0\.0\.1:27017/, 'the endpoint is still named');
});

test('a connection that is accepted and closed is named as an interceptor, not as a database that is down', () => {
  const failure = explainDatabaseFailure({
    database: 'mysql',
    error: Object.assign(new Error('Connection lost: The server closed the connection.'), { code: 'PROTOCOL_CONNECTION_LOST', fatal: true }),
    env: ENV,
  });
  const text = [failure.headline, ...failure.lines].join('\n');
  const advice = (failure.advice || []).join('\n');
  assert.equal(failure.kind, 'intercepted');
  assert.match(failure.headline, /something is listening at 127\.0\.0\.1:3306/);
  assert.match(failure.headline, /closed the connection without answering as MySQL/);
  assert.match(text, /proxy or VPN/, 'the case a laptop actually meets is named');
  assert.match(text, /Clash/, 'and the tool that produces it on this machine');
  assert.match(advice, /ss -ltnp 'sport = :3306'/, 'the fallback advice for a host this process cannot inspect');
  assert.match(advice, /docker-proxy/, 'the other holder, which is a stale port publish');
  assert.doesNotMatch(failure.headline, /not running|not reachable/, 'the headline does not call a server that answered absent');
});

test('a reset during the handshake is the same interceptor, by its other code', () => {
  const failure = explainDatabaseFailure({
    database: 'mysql',
    error: Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }),
    env: ENV,
  });
  assert.equal(failure.kind, 'intercepted');
});

test('a MongoDB connection reset by the other end is an interceptor too', () => {
  const failure = explainDatabaseFailure({
    database: 'mongodb',
    error: Object.assign(new Error('connect ECONNRESET 127.0.0.1:27017'), { name: 'MongoNetworkError', code: 'ECONNRESET' }),
    env: ENV,
  });
  assert.equal(failure.kind, 'intercepted');
  assert.match((failure.advice || []).join('\n'), /sport = :27017/);
});
