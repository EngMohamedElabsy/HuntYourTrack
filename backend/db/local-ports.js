'use strict';
/**
 * Where a checkout's two databases can be, and what to say when the one it was pointed at is not
 * there.
 *
 * A local run can mean two different MySQLs and two different MongoDBs, and they do not share a
 * port: the servers installed on the machine, on 3306 and 27017, and the ones this repository's
 * compose stack publishes, on 3307 and 27018. A .env written for one of those, on a machine running
 * the other, fails with "connect ECONNREFUSED 127.0.0.1:3306" and nothing that says which number is
 * right. That is the first local run for most people, so the failure path asks the other port what it
 * is and says what it found.
 *
 * The asking is a protocol check, not a port scan: an open TCP port only proves that something is
 * bound there. A MySQL answers an unknown user with ER_ACCESS_DENIED_ERROR, and a MongoDB answers a
 * credential-less ping with Unauthorized, so both can be identified by the answer they give rather
 * than by the convention of their port number.
 *
 * This is a diagnosis, not a fallback. Nothing here changes the port the process connects to: a run
 * that quietly moved to the other database would be writing into a store nobody named, and the
 * difference between "your MySQL answers on 3307" and "I used 3307 for you" is the whole point.
 */
const net = require('net');

const PORTS = {
  mysql: { installed: 3306, compose: 3307 },
  mongodb: { installed: 27017, compose: 27018 },
};

const LABELS = { mysql: 'MySQL', mongodb: 'MongoDB' };

/* The two ports only mean anything on this machine: the installed server and the compose one are
   both local. A run pointed at a host somewhere else is a deployment, where nothing here knows what
   answers on the next port - and asking would be a connection to an endpoint nobody named. */
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function isLocalHost(host) {
  return LOCAL_HOSTS.has(String(host || '').trim().toLowerCase());
}

/** Does anything accept a TCP connection at host:port inside ms? A refusal is false, never a throw. */
function tcpAnswers(host, port, ms = 1200) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    let settled = false;
    const done = (result) => {
      if (settled) return;
      settled = true;
      socket.removeAllListeners();
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(ms);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

/**
 * Did a MySQL answer here? The probe user does not exist, so a server answers 1045 (access denied) or
 * 1130 (host not allowed) and that answer is the proof. A closed port refuses before any handshake.
 */
async function mysqlAnswers(host, port, ms = 1500) {
  let mysql = null;
  try {
    mysql = require('mysql2/promise');
  } catch (err) {
    return false;
  }
  let connection = null;
  try {
    connection = await mysql.createConnection({ host, port, user: 'hyt_probe', password: '', connectTimeout: ms });
    return true;
  } catch (err) {
    return /^ER_/.test(String((err && err.code) || ''));
  } finally {
    if (connection) await connection.end().catch(() => {});
  }
}

/**
 * Did a MongoDB answer here? A credential-less ping succeeds on a server without auth and comes back
 * Unauthorized (13) or AuthenticationFailed (18) on one with it; a port with nothing behind it only
 * ever produces a server-selection timeout.
 */
async function mongoAnswers(host, port, ms = 1500) {
  let MongoClient = null;
  try {
    ({ MongoClient } = require('mongodb'));
  } catch (err) {
    return false;
  }
  const client = new MongoClient(`mongodb://${host}:${port}/admin`, {
    directConnection: true,
    serverSelectionTimeoutMS: ms,
    connectTimeoutMS: ms,
  });
  try {
    await client.db('admin').command({ ping: 1 });
    return true;
  } catch (err) {
    return Boolean(err && (err.name === 'MongoServerError' || /Authentication|Unauthorized/.test(String(err.message || ''))));
  } finally {
    await client.close().catch(() => {});
  }
}

/** The default check for a database: what is on this port, if anything. */
function checkFor(database) {
  const protocol = database === 'mongodb' ? mongoAnswers : mysqlAnswers;
  return async (host, port) => {
    if (await protocol(host, port)) return 'server';
    if (await tcpAnswers(host, port)) return 'other';
    return 'nothing';
  };
}

/** The line that names the setting to change, for the database this is about. */
function settingFor(database, host, port, databaseName) {
  if (database === 'mongodb') {
    const name = databaseName || '<database>';
    return `MONGO_URI=mongodb://${host}:${port}/${name}`;
  }
  return `MYSQL_PORT=${port}`;
}

/** What else the reader needs, whichever host the run was pointed at. */
function credentialsLine(kind) {
  return kind === 'mysql'
    ? ['The user, password and database name come from MYSQL_USER, MYSQL_PASSWORD and MYSQL_DB in .env; npm run migrate does not create the database.']
    : ['A MongoDB installed on this machine needs no credentials; the compose one takes the root user its URI carries.'];
}

/**
 * The lines a failed connection should print, in order: what did not answer, what did answer
 * instead, and the value that points this run at it.
 *
 * `check` is injected so the message can be tested without a network; it answers 'server', 'other'
 * (something is bound there and it is not this database) or 'nothing'.
 *
 * @param {object} options
 * @param {'mysql'|'mongodb'} options.database
 * @param {string} options.host
 * @param {number} options.port the port this process was pointed at
 * @param {string} [options.databaseName] the database name, for the MongoDB URI it prints
 * @param {(host: string, port: number) => Promise<'server'|'other'|'nothing'>} [options.check]
 * @returns {Promise<string[]>}
 */
async function describeMissing({ database, host, port, databaseName, check = checkFor(database) }) {
  const kind = database === 'mongodb' ? 'mongodb' : 'mysql';
  const label = LABELS[kind];
  const known = PORTS[kind];
  const configured = Number(port);
  const lines = [`Nothing answered at ${host}:${configured}.`];

  const others = Object.values(known).filter((value) => value !== configured);
  const found = [];
  /* Nothing is probed unless the host is this machine: the alternate ports are a local fact, and a
     connection to a host somebody else runs is not this file's business. The reader still gets the
     line that says what failed, and the setting to look at. */
  const local = isLocalHost(host);
  if (!local) {
    lines.push(`${host} is not this machine, so the other ${label} port was not probed. Check that the server is running and that ${kind === 'mysql' ? 'MYSQL_HOST and MYSQL_PORT' : 'MONGO_URI'} name it.`);
    return lines.concat(credentialsLine(kind));
  }
  for (const value of others) found.push({ value, state: await check(host, value) });
  const servers = found.filter((entry) => entry.state === 'server');
  const strangers = found.filter((entry) => entry.state === 'other');

  if (servers.length === 1) {
    const { value } = servers[0];
    const which = value === known.installed ? 'installed' : 'compose';
    if (which === 'installed') {
      lines.push(`A ${label} server answered on ${value}: that is the port this file expects, either a server installed on this machine or the compose stack publishing there. Point this run at it with ${settingFor(kind, host, value, databaseName)}.`);
      lines.push(`A compose stack moved off ${known.installed} publishes its own ${label} on ${known.compose}.`);
    } else {
      lines.push(`A ${label} server answered on ${value}: that is a compose stack publishing there because ${known.installed} is taken on this machine. Point this run at it with ${settingFor(kind, host, value, databaseName)}.`);
      lines.push(`A ${label} installed on this machine, or a stack publishing on the default port, listens on ${known.installed} instead.`);
    }
  } else if (servers.length > 1) {
    lines.push(`A ${label} server answered on both ${servers.map((entry) => entry.value).join(' and ')}, so two are running. Choose one: ${settingFor(kind, host, servers[0].value, databaseName)} for the installed server, ${settingFor(kind, host, servers[1].value, databaseName)} for the compose one.`);
  } else {
    if (strangers.length) {
      lines.push(`Something is listening on ${strangers.map((entry) => entry.value).join(' and ')}, but it did not answer as a ${label}. Check what is on that port before pointing this run at it.`);
    }
    lines.push(`Nothing answered as a ${label} on ${others.join(' or ')}. Start one: the compose stack publishes its ${label} on ${known.installed} (docker compose up -d), and a server already holding that port can be published on ${known.compose} instead.`);
  }

  return lines.concat(credentialsLine(kind));
}

module.exports = { PORTS, isLocalHost, tcpAnswers, mysqlAnswers, mongoAnswers, checkFor, describeMissing, settingFor };
