'use strict';
/**
 * Which driver errors mean "a database this process depends on is not there".
 *
 * One list, because two places decide it: the server's error handler (backend/app.js) and the
 * controller helper every route calls (backend/middleware/error.middleware.js). They disagreed, and
 * the disagreement was visible: with MySQL stopped, /api/v1/courses answered 503 DB_UNREACHABLE with
 * a sentence, and with MongoDB stopped, /api/v1/opportunities answered a bare 500 "Failed to fetch
 * opportunities" - the controller caught the driver error first and answered in its own shape.
 *
 * MySQL and MongoDB report the same situation differently: MySQL raises a system error code
 * (ECONNREFUSED), MongoDB raises its own error classes (MongoServerSelectionError) whose code is a
 * name rather than a number, sometimes on the cause rather than on the error itself. Both spellings
 * are here, and the walk looks at the error and at its cause.
 */

const UNREACHABLE_CODES = new Set([
  // Node and the MySQL driver
  'ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'EHOSTUNREACH', 'ENETUNREACH',
  'PROTOCOL_CONNECTION_LOST', 'PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR', 'POOL_CLOSED',
  // the MongoDB driver: selection failure when no server answers, and a closed topology
  'MongoServerSelectionError', 'MongoNetworkError', 'MongoNetworkTimeoutError', 'MongoTopologyClosedError',
]);

/**
 * Whether this error (or the error it wraps) says a database did not answer.
 *
 * @param {unknown} err
 * @returns {boolean}
 */
function isUnreachable(err) {
  const seen = new Set();
  let current = err;
  while (current && typeof current === 'object' && !seen.has(current)) {
    seen.add(current);
    const code = typeof current.code === 'string' ? current.code : '';
    const name = typeof current.name === 'string' ? current.name : '';
    if (UNREACHABLE_CODES.has(code) || UNREACHABLE_CODES.has(name)) return true;
    current = current.cause;
  }
  return false;
}

module.exports = { UNREACHABLE_CODES, isUnreachable };
