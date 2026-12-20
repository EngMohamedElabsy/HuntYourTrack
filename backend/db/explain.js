'use strict';
/**
 * A database refusal, in the words that name the cause and the change.
 *
 * A driver error says what happened to a socket. It does not say what the reader has to change, and
 * the two are not the same sentence: "ER_ACCESS_DENIED_ERROR" and "Authentication failed." both mean
 * a server ANSWERED and refused the credentials, which is the opposite of "nothing is running", and
 * a person who reads the wrong one spends an afternoon restarting a database that was never down.
 *
 * This module turns the error the driver returned into that sentence. It is pure: no connection, no
 * network, so a test can hand it the exact error objects a real server produced and read the answer.
 *
 * The four shapes it knows, and what each one is telling the reader:
 *
 *   driver       the module is not in node_modules. The install is incomplete, not the database.
 *   auth         a server answered and refused the credentials. A volume keeps the password it was
 *                created with, so a .env that changed after the volume did is the usual cause.
 *   auth-missing a server answered and wants credentials the URI does not carry.
 *   database     the server accepted the user and does not have the database named.
 *   intercepted  something ACCEPTED the connection and closed it without speaking the database's
 *                protocol. That is a proxy or VPN capturing local traffic, or a Docker port publish
 *                with no container behind it. A database server never does this.
 *   unreachable  nothing answered on that socket. This is the only one that means "not running",
 *                and it is the only one the caller still asks the other port about.
 */

const { describeEndpoint } = require('../lib/log-endpoint');

const DRIVER_MISSING = 'MODULE_NOT_FOUND';
/* Codes that mean the socket, not the credentials: nothing answered at all. ETIMEOUT is this
   repository's own timeout label (mode.js withTimeout), not a driver code. */
const SOCKET_CODES = new Set([
  'ECONNREFUSED', 'ETIMEDOUT', 'ETIMEOUT', 'ENOTFOUND',
  'EHOSTUNREACH', 'ENETUNREACH', 'EAI_AGAIN',
]);
/* Codes that mean something answered and then went away without speaking the protocol. This is the
   one failure a database server does not produce: it sends its handshake as soon as the socket opens. */
const INTERCEPTED_CODES = new Set([
  'ECONNRESET', 'EPIPE', 'PROTOCOL_CONNECTION_LOST', 'ER_HANDSHAKE_ERROR',
  'ER_MALFORMED_PACKET', 'ER_SERVER_LOST',
]);
const INTERCEPTED_MESSAGE = /closed the connection|connection .*closed|socket hang up|handshake/i;

function codeOf(error) {
  if (!error) return '';
  const raw = error.code !== undefined && error.code !== null ? error.code : error.errno;
  return raw === undefined || raw === null ? '' : String(raw);
}

function messageOf(error) {
  if (!error) return '';
  return String(error.message || error);
}

/** The user a mongodb:// URI authenticates as, or empty for a URI that carries no credentials. */
function mongoUser(uri) {
  try {
    return decodeURIComponent(new URL(String(uri || '')).username || '');
  } catch (err) {
    return '';
  }
}

/** The host and port inside a URI, for the line that shows what the URI should look like. */
function mongoTarget(uri) {
  try {
    const parsed = new URL(String(uri || 'mongodb://127.0.0.1:27017'));
    return { host: parsed.hostname || '127.0.0.1', port: parsed.port || '27017' };
  } catch (err) {
    return { host: '127.0.0.1', port: '27017' };
  }
}

/**
 * The connection was accepted and then closed without a word of the database's protocol.
 *
 * Named for what the reader can see and check, not for a guess about their setup: the port is held by
 * something, that something is not the database, and the two usual holders on a laptop are a proxy or
 * VPN that captures loopback traffic and a Docker port publish with no container behind it.
 */
function intercepted(what, where, port, detail) {
  return {
    kind: 'intercepted',
    headline: `something is listening at ${where} and closed the connection without answering as ${what} (${detail}).`,
    /* What the error means, and the two things that produce it. Who is actually holding the port is
       not a guess to print here: the caller inspects the port (backend/db/port-owner.js) and appends
       what it found. advice is the fallback for a host this process cannot inspect, which is any
       host that is not this machine. */
    lines: [
      `A running ${what} server answers as soon as the connection opens: its handshake is the first thing it sends. A connection that is accepted and then closed belongs to something in between.`,
      'On a laptop there are two of those. A proxy or VPN that captures local traffic: Clash and similar tools in TUN or redirect mode can take 127.0.0.1 as well as the internet, and the connection ends exactly like this. A Docker port publish whose container has not opened the port yet: the userland proxy accepts the connection and closes it when its dial inside the container fails.',
    ],
    advice: [
      `What holds the port: ss -ltnp 'sport = :${port}'`,
      'If that prints docker-proxy, the container behind it is gone: docker compose ps shows it, and docker compose up -d <service> starts it. If it prints anything else, or the machine runs a proxy or VPN, exclude 127.0.0.1 and localhost from it (or stop it for a minute) and run this again.',
    ],
  };
}

function driverMissing(what, error) {
  /* A MODULE_NOT_FOUND message carries the whole require stack after its first line, and the stack is
     what the reader is being spared. The first line names the module. */
  const reason = messageOf(error).split('\n')[0];
  return {
    kind: 'driver',
    headline: `the ${what} driver cannot be loaded from node_modules (${reason}).`,
    lines: [
      'This checkout has an install without the driver in it. An interrupted npm install leaves the package folder behind with no code in it, and npm can still exit 0.',
      'Run npm ci in the repository root, then start again. The lockfile pins the versions this build was tested with.',
    ],
  };
}

function explainMysql(error, env) {
  const code = codeOf(error);
  const target = `${env.mysql.host}:${env.mysql.port}/${env.mysql.database}`;
  const user = env.mysql.user || 'the configured user';

  if (code === DRIVER_MISSING) return driverMissing('mysql2', error);

  if (code === 'ER_ACCESS_DENIED_ERROR' || code === 'ER_ACCESS_DENIED_NO_PASSWORD_ERROR') {
    return {
      kind: 'auth',
      headline: `MySQL answered at ${target} and refused the user "${user}" with the password in MYSQL_PASSWORD.`,
      lines: [
        'The server is running. The password is what it does not accept.',
        'A MySQL data volume keeps the password it was created with, and changing MYSQL_PASSWORD does not change it. That is what a checkout whose .env was written before its volume existed looks like.',
        `Either put that first password in MYSQL_PASSWORD, or set the volume's copy to the one in .env: docker compose exec mysql mysql -uroot -p -e "ALTER USER '${user}'@'%' IDENTIFIED BY '<the MYSQL_PASSWORD in .env>';"`,
        'A volume created from this .env on its first start has the two in step already, which is why a clean clone never meets this.',
      ],
    };
  }

  if (code === 'ER_BAD_DB_ERROR') {
    return {
      kind: 'database',
      headline: `MySQL answered at ${target} and accepted the user, but it has no database named "${env.mysql.database}".`,
      lines: [
        `Create it, or point MYSQL_DB at the one that exists: docker compose exec mysql mysql -uroot -p -e "CREATE DATABASE ${env.mysql.database} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"`,
        'The compose stack creates the database on its volume\'s first start from MYSQL_DB. A volume created before that name was set does not have it.',
      ],
    };
  }

  if (INTERCEPTED_CODES.has(code) || INTERCEPTED_MESSAGE.test(messageOf(error))) {
    return intercepted('MySQL', target, env.mysql.port, code || messageOf(error).split('\n')[0]);
  }

  if (SOCKET_CODES.has(code)) {
    return { kind: 'unreachable', headline: `MySQL is not reachable at ${target} (${code}).`, lines: [] };
  }

  return { kind: 'unknown', headline: `MySQL failed at ${target} (${code || messageOf(error)}).`, lines: [] };
}

function explainMongo(error, env) {
  const code = codeOf(error);
  const message = messageOf(error);
  const endpoint = describeEndpoint(env.mongo && env.mongo.uri, env.mongo && env.mongo.db);
  const target = mongoTarget(env.mongo && env.mongo.uri);
  const user = mongoUser(env.mongo && env.mongo.uri);

  if (code === DRIVER_MISSING) return driverMissing('mongodb', error);

  if (code === '18' || /Authentication failed/i.test(message)) {
    return {
      kind: 'auth',
      headline: `MongoDB answered at ${endpoint} and refused the credentials in MONGO_URI.`,
      lines: [
        'MongoDB returns this one error for a wrong password and for an account that does not exist, so the error itself cannot say which of the two this is.',
        'The two causes: the password in MONGO_URI is not this data directory\'s root password, or the volume was created before the stack turned access control on, so the account MONGO_URI names was never created in it.',
        'Ask the container which one it is: docker compose exec mongodb mongosh --quiet --eval \'db.getSiblingDB("admin").system.users.countDocuments()\'',
        'Zero means the volume predates the credentials. Create the account from inside the container: db.getSiblingDB("admin").createUser({user: "<MONGO_INITDB_ROOT_USERNAME>", pwd: "<MONGO_INITDB_ROOT_PASSWORD>", roles: ["root"]}). MongoDB allows the first account to be created from inside the container. The other way out is docker compose down -v, which deletes the volume and everything in it.',
        'Above zero means the account exists and the password is not its. Put the password this volume was created with in MONGO_INITDB_ROOT_PASSWORD and in MONGO_URI together, or change it on the server with db.changeUserPassword().',
      ],
    };
  }

  if (code === '13' || /requires authentication|not authorized/i.test(message)) {
    if (!user) {
      return {
        kind: 'auth-missing',
        headline: `MongoDB answered at ${endpoint} and requires authentication, but MONGO_URI carries no credentials.`,
        lines: [
          'The stack starts MongoDB with access control on, from MONGO_INITDB_ROOT_USERNAME and MONGO_INITDB_ROOT_PASSWORD, and the URI has to carry the same pair with ?authSource=admin. A .env written before that change has the bare URI.',
          `MONGO_URI=mongodb://<MONGO_INITDB_ROOT_USERNAME>:<MONGO_INITDB_ROOT_PASSWORD>@${target.host}:${target.port}/${env.mongo.db}?authSource=admin`,
          'A MongoDB installed on this machine and started without access control is the one case that keeps the bare URI.',
        ],
      };
    }
    return {
      kind: 'auth-role',
      headline: `MongoDB accepted the credentials in MONGO_URI and does not allow "${user}" to read "${env.mongo.db}".`,
      lines: [
        'The account exists and the password is right. What it is missing is the role.',
        'The compose stack creates its root user with roles:["root"]. An account created by hand needs at least readWrite on this database.',
        `Grant it from inside the container: docker compose exec mongodb mongosh --quiet --eval 'db.getSiblingDB("${env.mongo.db}").grantRolesToUser("${user}", [{role: "readWrite", db: "${env.mongo.db}"}])'`,
      ],
    };
  }

  if (INTERCEPTED_CODES.has(code) || INTERCEPTED_MESSAGE.test(message)) {
    return intercepted('MongoDB', endpoint, target.port, code || message.split('\n')[0]);
  }

  if (SOCKET_CODES.has(code)) {
    return { kind: 'unreachable', headline: `MongoDB is not reachable at ${endpoint} (${code}).`, lines: [] };
  }

  return { kind: 'unknown', headline: `MongoDB failed at ${endpoint} (${code || message}).`, lines: [] };
}

/**
 * The sentence and the lines for one failed connection.
 *
 * @param {object} options
 * @param {'mysql'|'mongodb'} options.database
 * @param {Error} options.error the error the driver returned
 * @param {object} options.env the resolved environment (backend/config/env.js)
 * @returns {{kind: string, headline: string, lines: string[]}}
 */
function explainDatabaseFailure({ database, error, env }) {
  return database === 'mongodb' ? explainMongo(error, env) : explainMysql(error, env);
}

module.exports = { explainDatabaseFailure, mongoUser, mongoTarget, SOCKET_CODES, INTERCEPTED_CODES };
