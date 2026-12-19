'use strict';
/**
 * The two local paths, and the one file they share.
 *
 * `cp .env.example .env` is the first command in both the README's "full stack, with both databases
 * on this machine" path and its Docker path, and the file can only name one set of database ports. It
 * names the servers installed on the machine, 3306 and 27017, because that is the path where the
 * copied file has to work untouched: the compose path gives the app container its own MYSQL_HOST,
 * MYSQL_PORT and MONGO_URI, so the values in .env never reach it.
 *
 * This drifted once, and every check stayed green. .env.example carried 3307 and 27018, the ports
 * compose publishes, under a header that said the values pointed at a MySQL installed on the machine.
 * CI sets its own MYSQL_PORT and MONGO_URI, so nothing ever read the file a person copies: a laptop
 * with MySQL on 3306 got `connect ECONNREFUSED 127.0.0.1:3307` from `npm run migrate`, and the
 * message told it to start Docker. This check reads the file instead.
 *
 *   node scripts/ci/verify-env-example.js
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');

/** The settings a reader gets from the file: the assignments, not the commented examples. */
function readEnv(text) {
  const values = {};
  for (const line of String(text).split('\n')) {
    if (/^\s*#/.test(line)) continue;
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (match) values[match[1]] = match[2];
  }
  return values;
}

/** One service's block from docker-compose.yml, by the 2-space key it starts with. */
function service(text, name) {
  const lines = String(text).split('\n');
  const start = lines.findIndex((line) => line.trim() === `${name}:` && /^  \S/.test(line));
  if (start < 0) return '';
  const block = [lines[start]];
  for (const line of lines.slice(start + 1)) {
    if (/^  \S/.test(line)) break;
    block.push(line);
  }
  return block.join('\n');
}

const failures = [];
function check(condition, message) {
  if (condition) {
    console.log(`  ok  ${message}`);
  } else {
    failures.push(message);
    console.log(`  FAIL ${message}`);
  }
}

const envText = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');
const env = readEnv(envText);
const composeText = fs.readFileSync(path.join(ROOT, 'docker-compose.yml'), 'utf8');
const app = service(composeText, 'app');
const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');

console.log('.env.example is the local-install file a person copies:');
check(env.MYSQL_HOST === '127.0.0.1', 'MYSQL_HOST is 127.0.0.1');
check(env.MYSQL_PORT === '3306', 'MYSQL_PORT is 3306, the port a MySQL installed on the machine listens on');

const mongo = String(env.MONGO_URI || '');
check(/^mongodb:\/\/(?:[^@\s]+@)?127\.0\.0\.1:27017\//.test(mongo),
  'MONGO_URI reaches 127.0.0.1:27017, the port a MongoDB installed on the machine listens on');
/* The compose stack starts MongoDB with access control on, from its root-init values, so a URI with
   no credentials reaches the port and is refused - the same broken laptop with a different error.
   The file carries the credentials the container is initialised with, and the native-install case
   without access control is documented beside it as the exception, not made the default. */
check(mongo.includes('@'), 'MONGO_URI carries the credentials the compose stack initialises MongoDB with');
check(
  new RegExp('^mongodb://' + String(env.MONGO_INITDB_ROOT_USERNAME || '') + ':'
    + String(env.MONGO_INITDB_ROOT_PASSWORD || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    + '@127\\.0\\.0\\.1:27017/').test(mongo),
  'MONGO_URI names the same user and password as MONGO_INITDB_ROOT_USERNAME and MONGO_INITDB_ROOT_PASSWORD'
);
check(/[?&]authSource=admin\b/.test(mongo), 'MONGO_URI authenticates against the admin database, as the root-init account is created there');

console.log('docker-compose.yml gives its app its own database settings, so the file above does not reach it:');
check(/MYSQL_HOST:\s*mysql/.test(app), 'the app service sets MYSQL_HOST: mysql');
check(/MYSQL_PORT:\s*3306/.test(app), 'the app service sets MYSQL_PORT: 3306');
check(/MONGO_URI:\s*mongodb:\/\/[^@\s]+@mongodb:27017/.test(app),
  'the app service builds its own MONGO_URI at the mongodb service on 27017');

console.log('and it publishes its databases somewhere else, which the file has to say:');
/* The published port and the port .env names have to be the same number: that is what makes a
   command run on this machine reach the container without an edit, which is the whole point of
   copying the file. A machine that already holds 3306 or 27017 publishes elsewhere and moves .env
   with it, and the commented block at the end of the file shows that case. */
check(/127\.0\.0\.1:\$\{MYSQL_PORT_PUBLISHED:-3306\}:3306/.test(composeText),
  'MySQL is published on MYSQL_PORT_PUBLISHED, default 3306, bound to 127.0.0.1');
check(/127\.0\.0\.1:\$\{MONGO_PORT_PUBLISHED:-27017\}:27017/.test(composeText),
  'MongoDB is published on MONGO_PORT_PUBLISHED, default 27017, bound to 127.0.0.1');
/* A database published on every interface is reachable by anything on the network the laptop is
   plugged into, and the sample passwords are in this repository. The host path uses 127.0.0.1, and
   the app container reaches the databases by service name over the compose network, so binding the
   published ports to loopback costs neither path anything. */
check(!/^\s*-\s*"?\$\{MYSQL_PORT_PUBLISHED/m.test(composeText) && !/^\s*-\s*"?\$\{MONGO_PORT_PUBLISHED/m.test(composeText),
  'neither database is published on every interface');
check(env.MYSQL_PORT_PUBLISHED === env.MYSQL_PORT,
  'MYSQL_PORT_PUBLISHED and MYSQL_PORT are the same number, so a host command reaches the container');
check(/^\s*#\s*MYSQL_PORT_PUBLISHED=3307\s*$/m.test(envText) && /^\s*#\s*MYSQL_PORT=3307\s*$/m.test(envText),
  '.env.example shows the both-installed case in its compose block (publish 3307, name 3307)');
check(/^\s*#\s*MONGO_PORT_PUBLISHED=27018\s*$/m.test(envText)
  && /^\s*#\s*MONGO_URI=mongodb:\/\/[^@\s]+@127\.0\.0\.1:27018\//m.test(envText),
  '.env.example shows the both-installed MongoDB case (publish 27018, name 27018)');

console.log('the README asks for the same two ports the file carries:');
check(/MySQL 8 on port 3306, MongoDB 7 on port 27017/.test(readme),
  'the local-install section says 3306 and 27017');

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed. .env.example has to work for the local install it is copied for; the compose path sets its own values.`);
  process.exit(1);
}
console.log('\n✓ .env.example points at a local install, and docker-compose.yml does not depend on it.');
