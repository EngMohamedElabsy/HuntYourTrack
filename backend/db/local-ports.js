'use strict';
/**
 * Where a checkout's two databases can be, and what to say when the one it was pointed at is not
 * there.
 *
 * A local run can mean two different MySQLs and two different MongoDBs, and they do not share a
 * port: the servers installed on the machine, on 3306 and 27017, and the ones this repository's
 * compose stack publishes, on 3307 and 27018. A .env written for one of those, on a machine running
 * the other, fails with "connect ECONNREFUSED 127.0.0.1:3306" and nothing that says which number is
 * right. That is the first local run for most people, so the failure path asks the other port
 * whether anything is listening and says what it found.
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

/** Does anything accept a TCP connection at host:port inside ms? A refusal is false, never a throw. */
function answers(host, port, ms = 1200) {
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

/** The line that names the setting to change, for the database this is about. */
function settingFor(database, host, port, databaseName) {
  if (database === 'mongodb') {
    const name = databaseName || '<database>';
    return `MONGO_URI=mongodb://${host}:${port}/${name}`;
  }
  return `MYSQL_PORT=${port}`;
}

/**
 * The lines a failed connection should print, in order: what did not answer, what did answer
 * instead, and the value that points this run at it.
 *
 * `check` is injected so the message can be tested without a network.
 *
 * @param {object} options
 * @param {'mysql'|'mongodb'} options.database
 * @param {string} options.host
 * @param {number} options.port the port this process was pointed at
 * @param {string} [options.databaseName] the database name, for the MongoDB URI it prints
 * @param {(host: string, port: number) => Promise<boolean>} [options.check]
 * @returns {Promise<string[]>}
 */
async function describeMissing({ database, host, port, databaseName, check = answers }) {
  const kind = database === 'mongodb' ? 'mongodb' : 'mysql';
  const label = LABELS[kind];
  const known = PORTS[kind];
  const configured = Number(port);
  const lines = [`Nothing answered at ${host}:${configured}.`];

  const others = Object.values(known).filter((value) => value !== configured);
  const listening = [];
  for (const value of others) {
    if (await check(host, value)) listening.push(value);
  }

  if (listening.length === 1) {
    const value = listening[0];
    const which = value === known.installed ? 'installed' : 'compose';
    if (which === 'installed') {
      lines.push(`Something is listening on ${value}: that is a ${label} installed on this machine. Point this run at it with ${settingFor(kind, host, value, databaseName)}.`);
      lines.push(`The compose stack publishes its own ${label} on ${known.compose}.`);
    } else {
      lines.push(`Something is listening on ${value}: that is the ${label} this repository's compose stack publishes. Point this run at it with ${settingFor(kind, host, value, databaseName)}.`);
      lines.push(`A ${label} installed on this machine listens on ${known.installed} instead.`);
    }
  } else if (listening.length > 1) {
    lines.push(`Something answered on both ${others.join(' and ')}, so two ${label} servers are running. Choose one: ${settingFor(kind, host, others[0], databaseName)} for the installed server, ${settingFor(kind, host, others[1], databaseName)} for the compose one.`);
  } else {
    lines.push(`Nothing answered on ${others.join(' or ')} either. Start a ${label}: one installed on this machine listens on ${known.installed}, and the compose stack publishes its own on ${known.compose}.`);
  }

  if (kind === 'mysql') {
    lines.push('The user, password and database name come from MYSQL_USER, MYSQL_PASSWORD and MYSQL_DB in .env; npm run migrate does not create the database.');
  } else {
    lines.push('A MongoDB installed on this machine needs no credentials; the compose one takes the root user its URI carries.');
  }
  return lines;
}

module.exports = { PORTS, answers, describeMissing, settingFor };
