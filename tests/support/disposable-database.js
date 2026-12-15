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
 * So the runner refuses unless BOTH names look disposable, meaning a word test, ci or smoke stands
 * on its own in the name (huntyourtrack_test, hyt_boot_smoke), or the person running it says in so
 * many words that this database is meant to be written to: HYT_ALLOW_TEST_WRITES=1.
 *
 * CI's database jobs name their databases huntyourtrack and huntyourtrack_catalog, the same as the
 * demo, so they cannot pass on the name. They set HYT_ALLOW_TEST_WRITES=1 on the step, in the open,
 * which is the honest statement that their database is a throwaway one.
 */
const DISPOSABLE = /(^|[^a-z0-9])(test|ci|smoke)([^a-z0-9]|$)/i;

/** true when a database name carries test, ci or smoke as a word of its own */
function looksDisposable(name) {
  return DISPOSABLE.test(String(name === undefined || name === null ? '' : name));
}

/**
 * The verdict for one run: { ok, why }. `names` is { mysql, mongo }, as config/env.js resolves them
 * (the suite reads the same two), and `environment` is process.env.
 */
function verdict(names, environment) {
  const optIn = String((environment || {}).HYT_ALLOW_TEST_WRITES || '').trim();
  if (optIn === '1') return { ok: true, why: 'HYT_ALLOW_TEST_WRITES=1' };
  const bad = [];
  if (!looksDisposable(names.mysql)) bad.push(`MySQL "${names.mysql}"`);
  if (!looksDisposable(names.mongo)) bad.push(`MongoDB "${names.mongo}"`);
  if (!bad.length) return { ok: true, why: 'both names look disposable' };
  return {
    ok: false,
    why: `REFUSED: the database suite writes users and threads, and ${bad.join(' and ')} ${bad.length > 1 ? 'do' : 'does'} not look disposable (no test, ci or smoke in the name). `
      + 'Point MYSQL_DB and MONGO_DB at throwaway databases, or set HYT_ALLOW_TEST_WRITES=1 if this one is meant to be written to and wiped.',
  };
}

module.exports = { looksDisposable, verdict };
