'use strict';
/**
 * What schema this build needs, held against what the database has.
 *
 * WHY. backend/db/migrate.js records each file it applies in `schema_migrations`, and nothing read
 * that ledger back except `npm run self-test`. So a database holding 41 of 49 migrations answered
 * /api/v1/health with 200 "ok" (it has tables, and it answers SELECT VERSION()), the container's
 * health check passed, and the routes that need the missing tables answered 500 with
 * "Internal server error" - which is what a person reads as "the deploy is broken somewhere". The
 * table COUNT was never the question: a database with the wrong schema has plenty of tables.
 *
 * The ledger is the question, so this module asks it and nothing else. It takes a query runner
 * rather than reaching for the pool, so the comparison is testable without a database, and so the
 * caller decides which connection it is about (the app's pool, a probe database, a transaction).
 *
 * The plan comes from database/mysql/manifest.json through migration-plan.js - the same list the
 * migrator runs - so this cannot drift from what `npm run migrate` would do.
 */
const { loadPlan } = require('./migration-plan');

/** The migrator's own ledger. A database without it has run nothing this build knows about. */
const LEDGER = 'schema_migrations';
/** MySQL: ER_NO_SUCH_TABLE. The one error that means "no ledger yet", not "cannot reach the database". */
const ER_NO_SUCH_TABLE = 1146;

/* Read once. The plan is files on disk, and a readiness probe runs every ten seconds: parsing 49
   entries and stat-ing them on each probe would be work nobody asked for. A failure is cached too,
   because it is the same broken tree on every call, and it is reported rather than thrown twice. */
let cachedPlan = null;
let cachedPlanError = null;

function plan() {
  if (cachedPlan) return cachedPlan;
  if (cachedPlanError) throw cachedPlanError;
  try {
    cachedPlan = loadPlan();
    return cachedPlan;
  } catch (err) {
    cachedPlanError = err;
    throw err;
  }
}

/** Only for tests that need a clean read of the tree; nothing in the server calls it. */
function forgetPlan() {
  cachedPlan = null;
  cachedPlanError = null;
}

function isMissingTable(err) {
  return Number(err && err.errno) === ER_NO_SUCH_TABLE;
}

/**
 * @param {(sql: string, params?: any[]) => Promise<object[]>} queryAll
 * @returns {Promise<{ok: boolean, known: boolean, expected: number, applied: number,
 *                    missing: string[], extra: string[], problem: string|null}>}
 *
 * `ok` is false only when a migration the plan lists has not been applied. Rows the plan no longer
 * lists are reported in `extra` and do not fail the check: migrate.js already warns about them
 * (a rename, which nothing re-runs), and they cannot make a route miss a table.
 */
async function schemaState(queryAll) {
  const expected = plan().map((entry) => entry.file);
  let rows;
  try {
    rows = await queryAll(`SELECT filename FROM ${LEDGER}`);
  } catch (err) {
    if (!isMissingTable(err)) throw err;
    return {
      ok: false,
      known: false,
      expected: expected.length,
      applied: 0,
      missing: expected.slice(),
      extra: [],
      problem: `${LEDGER} does not exist, so no migration has been applied to this database. Run: npm run migrate`,
    };
  }

  const applied = new Set((rows || []).map((row) => String(row.filename)));
  const missing = expected.filter((file) => !applied.has(file));
  const extra = [...applied].filter((file) => !expected.includes(file)).sort();
  const appliedCount = expected.length - missing.length;

  return {
    ok: missing.length === 0,
    known: true,
    expected: expected.length,
    applied: appliedCount,
    missing,
    extra,
    problem: missing.length === 0
      ? null
      : `schema behind: ${appliedCount} of ${expected.length} migrations applied, ${missing.length} missing `
        + `(first: ${missing[0]}). Run: npm run migrate`,
  };
}

module.exports = { schemaState, LEDGER, ER_NO_SUCH_TABLE, forgetPlan };
