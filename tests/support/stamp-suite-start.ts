/* INSTRUMENTATION, not a fix.
 *
 * The lite server prints the clock when it first answers health (backend/routes/health.api.routes.js).
 * This prints the clock when the suite starts running tests. Two readings in one log, and a failure
 * that arrives with `read ECONNRESET` can be placed on one side of them or the other: before the
 * server answered, or well after it. It records and changes nothing else - no retry, no wait, no
 * timeout - because the event it exists for has happened once and is not yet understood.
 */
export default async function stampSuiteStart(): Promise<void> {
  console.error(`[shard] suite starts at ${new Date().toISOString()}`);
}
