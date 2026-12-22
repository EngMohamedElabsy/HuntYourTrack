'use strict';
/**
 * What this machine still remembers about accounts that are no longer in MySQL.
 *
 *   node scripts/local/recover-accounts.js                  the list, from MongoDB's event log
 *   node scripts/local/recover-accounts.js --json           the same, machine-readable
 *   node scripts/local/recover-accounts.js --binlog-command print the mysqlbinlog command to run
 *
 * WHY. Accounts that a person created by hand can vanish from MySQL without anything deleting a
 * row: `npm run reset` is `migrate --drop` and then the seed, and `--drop` drops every table and
 * view in whichever database MYSQL_DB names. The rows come back only as the five seats the seed
 * creates. Nothing in this repository deletes an account one at a time.
 *
 * TWO PLACES STILL HOLD EVIDENCE, and this script reads the one that cannot damage anything.
 *
 *   MongoDB `event_log`   every registration writes {type:'auth.register', email, role, actorId, at}
 *                         and every sign-in writes 'auth.login' with the same fields
 *                         (backend/db/mongo.js:70, called from backend/routes/auth.api.routes.js).
 *                         That gives the addresses, the roles and the dates - the list - but not the
 *                         passwords, which only ever existed as a hash in MySQL.
 *
 *   MySQL's binary log    MySQL 8 ships with log_bin=ON, and it records every INSERT into `accounts`
 *                         including the hash. This script does NOT read it: the binlog lives in the
 *                         server's data directory, `mysqlbinlog` is a separate program, and replaying
 *                         anything is a write. It prints the command instead, and the replay belongs
 *                         to whoever owns the database, run against a scratch database first.
 *
 * WHAT IT NEVER DOES: it writes nothing, anywhere. Every query below is a read, and there is no flag
 * that makes it write. Recovering the rows is a decision for the person whose database it is.
 */
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const env = require(path.join(ROOT, 'backend', 'config', 'env'));
const mongo = require(path.join(ROOT, 'backend', 'db', 'mongo'));

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const binlogCommand = args.includes('--binlog-command');

/** The addresses this Mongo remembers, with the roles they held and when they were seen. */
async function rememberedAccounts() {
  await mongo.connect();
  const { events } = mongo.collections();
  const rows = await events
    .find({ type: { $in: ['auth.register', 'auth.login', 'auth.onboard', 'auth.onboarding.save'] } })
    .project({ type: 1, email: 1, role: 1, at: 1, actorId: 1 })
    .sort({ at: 1 })
    .toArray();
  const byEmail = new Map();
  for (const row of rows) {
    const email = String(row.email || '').trim().toLowerCase();
    if (!email) continue;
    const seen = byEmail.get(email) || { email, roles: new Set(), first: row.at, last: row.at, registrations: 0, signIns: 0 };
    if (row.role) seen.roles.add(String(row.role));
    if (!seen.first || row.at < seen.first) seen.first = row.at;
    if (!seen.last || row.at > seen.last) seen.last = row.at;
    if (row.type === 'auth.register') seen.registrations += 1;
    if (row.type === 'auth.login') seen.signIns += 1;
    byEmail.set(email, seen);
  }
  return [...byEmail.values()].map((row) => ({
    email: row.email,
    roles: [...row.roles],
    firstSeen: row.first,
    lastSeen: row.last,
    registrations: row.registrations,
    signIns: row.signIns,
  }));
}

function printBinlogCommand() {
  const db = env.mysql.database;
  console.log('# The hashes are in MySQL\'s binary log if log_bin is ON (the MySQL 8 default).');
  console.log('# Run these on the machine that holds the database, and never against the live one:');
  console.log('');
  console.log('mysql -h ' + env.mysql.host + ' -P ' + env.mysql.port + ' -u ' + env.mysql.user + ' -p -e "SHOW VARIABLES LIKE \'log_bin\'; SHOW BINARY LOGS;"');
  console.log('');
  console.log('# Then, for each binlog file, print the INSERTs into accounts (read-only: it only reads the file):');
  console.log('mysqlbinlog --base64-output=DECODE-ROWS -v /var/lib/mysql/binlog.0000NN \\');
  console.log("  | grep -B2 -A8 'INSERT INTO `accounts`'");
  console.log('');
  console.log('# Replay into a scratch database, never into ' + db + ':');
  console.log('#   1. create ' + db + '_recovered and run: npm run migrate   (with MYSQL_DB=' + db + '_recovered)');
  console.log('#   2. apply only the INSERT statements for `accounts` that the step above printed');
  console.log('#   3. check the count and the roles before pointing anything at it');
  console.log('');
  console.log('# If SHOW VARIABLES LIKE \'log_bin\' answers OFF, this route is closed: only the list below survives.');
}

async function main() {
  if (binlogCommand) {
    printBinlogCommand();
    return;
  }
  const accounts = await rememberedAccounts();
  if (asJson) {
    console.log(JSON.stringify({ readOnly: true, count: accounts.length, accounts }, null, 2));
    return;
  }
  console.log('[recover] read-only: nothing below is written, and this script has no flag that writes.');
  console.log('[recover] source: MongoDB event_log in ' + env.mongo.db + ' (' + env.mongo.uri.replace(/\/\/[^@]*@/, '//***@') + ')');
  if (!accounts.length) {
    console.log('[recover] no registration or sign-in events are recorded in that database.');
    console.log('[recover] that means either nothing was ever registered through this server, or the event log is in another database.');
    return;
  }
  console.log('');
  console.log('email'.padEnd(34) + 'roles'.padEnd(12) + 'first seen'.padEnd(22) + 'sign-ins');
  console.log('-'.repeat(80));
  for (const row of accounts) {
    console.log(
      row.email.padEnd(34)
      + (row.roles.join(',') || '-').padEnd(12)
      + String(row.firstSeen ? new Date(row.firstSeen).toISOString() : '-').padEnd(22)
      + row.signIns,
    );
  }
  console.log('');
  console.log('[recover] ' + accounts.length + ' address(es). Passwords are not here: only their hashes ever existed, in MySQL.');
  console.log('[recover] for the rows themselves, run: node scripts/local/recover-accounts.js --binlog-command');
}

main().then(
  async () => { try { await mongo.close(); } catch (err) { /* already closed */ } process.exit(0); },
  async (err) => { console.error('[recover] could not read the event log:', err && err.message ? err.message : err); process.exit(1); },
);
