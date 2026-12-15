'use strict';
/**
 * Refuses a request when the database has not applied a migration this build needs, and says which
 * file, before a route runs.
 *
 * WHY. backend/db/schema-state.js already compares the migrator's ledger against the manifest, and
 * backend/db/mysql.js health() already carries the answer - but only /api/v1/health read it. A
 * database one migration behind therefore served normally, and each route that touched the new
 * column failed on its own: backend/routes/social.api.routes.js selected `u.full_name_ar`, MySQL
 * answered ER_BAD_FIELD_ERROR 1054, backend/app.js errorHandler turned that into a 503 that could
 * only say "a table or column this version needs is missing", and the search page drew an empty
 * state while its header still counted 72 results. The owner hit exactly that, and the log he sent
 * was 479 lines of the same error with no file named anywhere in it.
 *
 * So the ledger is read once, in front of the routers, and a build that is behind answers one
 * sentence that names the migration file and the command that applies it. The driver error never
 * gets the chance to be the explanation.
 *
 * NOT A HEALTH CHECK. /health is exempt: it is the endpoint that reports this state, and a health
 * probe that 503s because the answer is "behind" cannot be read. Everything else under /api/v1 is
 * gated in full mode only - lite mode has no database to be behind.
 *
 * CHEAP. The comparison is two queries against the ledger, and it is cached for SCHEMA_TTL_MS so a
 * page that makes twenty calls in a second does not ask twenty times. A failure to read the ledger
 * is not a refusal: an unreachable database already has its own answer from the error handler, and
 * this middleware must never be the reason a request that would have worked is refused.
 */
const { schemaState } = require('../db/schema-state');
const failures = require('../lib/failures');

/** How long one answer is reused. Ten seconds is short enough that a migrate followed by a reload
 *  is visible, and long enough that a burst of calls pays for one comparison. */
const SCHEMA_TTL_MS = 10 * 1000;

/**
 * @param {object} options
 * @param {(sql: string, params?: any[]) => Promise<object[]>} options.queryAll
 * @param {'full'|'lite'} [options.mode]
 * @param {number} [options.ttlMs]
 * @param {() => Promise<object>} [options.state] the comparison, for tests; defaults to schemaState
 * @param {() => number} [options.now]
 * @returns {(req, res, next) => Promise<void>}
 */
function createSchemaGate(options = {}) {
  const { queryAll, mode = 'full' } = options;
  const ttlMs = Number.isFinite(options.ttlMs) ? options.ttlMs : SCHEMA_TTL_MS;
  const now = typeof options.now === 'function' ? options.now : () => Date.now();
  /* The comparison itself is injectable so the refusal shape can be tested without a database;
   * every caller in the server passes queryAll and gets schemaState. */
  const readState = typeof options.state === 'function' ? options.state : () => schemaState(queryAll);
  let cached = null;
  let cachedAt = 0;

  async function state() {
    const stamp = now();
    if (cached && stamp - cachedAt < ttlMs) return cached;
    try {
      cached = await readState();
      cachedAt = stamp;
    } catch (err) {
      /* Unreadable ledger: say nothing and let the request through. The route, or the health
       * endpoint, will answer for the database. */
      cached = null;
      cachedAt = 0;
      return null;
    }
    return cached;
  }

  return async function schemaGate(req, res, next) {
    if (mode !== 'full') return next();
    const path = String(req.path || '');
    if (path === '/health' || path.startsWith('/health/')) return next();
    const current = await state();
    if (!current || current.ok !== false) return next();
    const missing = Array.isArray(current.missing) ? current.missing : [];
    const count = missing.length;
    const message = count
      ? `The database schema is behind this build: ${count} migration${count === 1 ? '' : 's'} this version needs ${count === 1 ? 'has' : 'have'} not been applied (${missing.join(', ')}). Run: npm run migrate`
      : 'The database schema is behind this build. Run: npm run migrate';
    /* The same refusal shape backend/app.js errorHandler writes, so a caller reads one thing whether
     * the gate or a driver error answered: the same keys, and a code (SCHEMA_BEHIND) that is the
     * same code the handler uses when a driver error gets past this gate. */
    res.status(503).json(failures.envelope({
      code: 'SCHEMA_BEHIND',
      message,
      source: 'backend/middleware/schema-gate.js',
      path,
      extra: {
        schema: {
          expected: current.expected,
          applied: current.applied,
          missing,
        },
        hint: 'run npm run migrate',
      },
    }));
  };
}

/** Forget the cached answer. Only tests and the boot log need this. */
function schemaGateForget() {
  /* Nothing is stored at module level; kept so a caller has one name for "start clean" and so this
   * module's contract does not change if the cache ever moves out of the closure. */
}

module.exports = { createSchemaGate, schemaGateForget, SCHEMA_TTL_MS };
