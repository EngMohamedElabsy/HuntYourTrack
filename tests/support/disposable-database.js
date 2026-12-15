'use strict';
/*
 * Which databases the database-backed suites may write into.
 *
 * Those suites create accounts, threads, reports and saves, and they delete what they remember
 * creating. A killed or crashed run leaves the rest behind, and a stray probe leaves it too. When
 * the names they read are the same defaults the demo reads (MYSQL_DB huntyourtrack, Mongo
 * huntyourtrack_catalog), that residue lands on the database a person demos from, where it is read
 * as product content: "API test thread" sat at the top of the admin messages list that way.
 *
 * The fix is separation, not cleanup. The suite has its own two databases, named here, and it uses
 * them when nobody says otherwise: config/env.js prefers MYSQL_DB/MONGO_DB from the environment,
 * and the runner sets those from this module before env.js is required, so a .env written for the
 * demo cannot pull the suite back onto the demo's names.
 *
 * The demo's two names are refused outright. There is no environment variable that unlocks them,
 * because the one that used to (HYT_ALLOW_TEST_WRITES=1) is exactly how a throwaway-looking CI job
 * came to write into databases called huntyourtrack. The opt-in still exists for a database whose
 * name is neither the demo's nor disposable (somebody's `scratchdb`), which is a person saying in
 * so many words that this one is meant to be written to.
 *
 * A note on CI: its database jobs run throwaway containers, so they now name them the suite's own
 * names (huntyourtrack_test, huntyourtrack_test_catalog) rather than borrowing the demo's and
 * opting in. A container that is discarded is a test database; naming it one costs nothing and
 * removes the only remaining path from a test run into a demo database.
 */

/** The names the demo reads. Nothing that writes may use either one. */
const DEMO_DATABASES = { mysql: 'huntyourtrack', mongo: 'huntyourtrack_catalog' };

/** The suite's own databases: what it writes to when nobody says otherwise. */
const SUITE_DATABASES = { mysql: 'huntyourtrack_test', mongo: 'huntyourtrack_test_catalog' };

const DISPOSABLE = /(^|[^a-z0-9])(test|ci|smoke)([^a-z0-9]|$)/i;

/** true when a database name carries test, ci or smoke as a word of its own */
function looksDisposable(name) {
  return DISPOSABLE.test(String(name === undefined || name === null ? '' : name));
}

/** true when this name is one of the demo's own databases */
function isDemoDatabase(name) {
  const value = String(name === undefined || name === null ? '' : name);
  return value === DEMO_DATABASES.mysql || value === DEMO_DATABASES.mongo;
}

/**
 * The two database names a run will use, from the process environment alone. `.env` is deliberately
 * not consulted: it is the demo's file, and a suite that inherited it would write where the demo
 * reads. Unset means the suite's own names.
 */
function resolveFrom(environment) {
  const env = environment || {};
  const mysql = String(env.MYSQL_DB || '').trim() || SUITE_DATABASES.mysql;
  const mongo = String(env.MONGO_DB || env.MONGO_DB_NAME || '').trim() || SUITE_DATABASES.mongo;
  return { mysql, mongo };
}

/**
 * The verdict for one run: { ok, why }. `names` is { mysql, mongo } as resolved above, and
 * `environment` is process.env.
 */
function verdict(names, environment) {
  if (isDemoDatabase(names.mysql) || isDemoDatabase(names.mongo)) {
    const named = [names.mysql, names.mongo].filter(isDemoDatabase).join(' and ');
    return {
      ok: false,
      why: `REFUSED: ${named} ${named.includes(' and ') ? 'are' : 'is'} the demo's own database, and the database suite writes accounts and threads. `
        + `The suite has its own: MySQL "${SUITE_DATABASES.mysql}" and MongoDB "${SUITE_DATABASES.mongo}", which it uses when MYSQL_DB and MONGO_DB are unset. `
        + 'No override unlocks the demo\'s names: point MYSQL_DB and MONGO_DB at disposable databases instead.',
    };
  }
  const optIn = String((environment || {}).HYT_ALLOW_TEST_WRITES || '').trim();
  if (optIn === '1') return { ok: true, why: 'HYT_ALLOW_TEST_WRITES=1' };
  const bad = [];
  if (!looksDisposable(names.mysql)) bad.push(`MySQL "${names.mysql}"`);
  if (!looksDisposable(names.mongo)) bad.push(`MongoDB "${names.mongo}"`);
  if (!bad.length) return { ok: true, why: 'both names look disposable' };
  return {
    ok: false,
    why: `REFUSED: the database suite writes users and threads, and ${bad.join(' and ')} ${bad.length > 1 ? 'do' : 'does'} not look disposable (no test, ci or smoke in the name). `
      + `Point MYSQL_DB and MONGO_DB at throwaway databases, or leave them unset to use the suite's own ("${SUITE_DATABASES.mysql}", "${SUITE_DATABASES.mongo}"), `
      + 'or set HYT_ALLOW_TEST_WRITES=1 if this one is meant to be written to and wiped.',
  };
}

module.exports = {
  DEMO_DATABASES,
  SUITE_DATABASES,
  looksDisposable,
  isDemoDatabase,
  resolveFrom,
  verdict,
};
