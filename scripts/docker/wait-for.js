'use strict';
/**
 * Block until one service answers, for the container entrypoint.
 *
 *   node scripts/docker/wait-for.js mysql
 *   node scripts/docker/wait-for.js mongo
 *
 * Exits 0 as soon as the service answers, 1 after WAIT_TIMEOUT_MS (default 60s).
 */
const which = process.argv[2];
const timeoutMs = Number(process.env.WAIT_TIMEOUT_MS || 60000);
const deadline = Date.now() + timeoutMs;

async function probe() {
  if (which === 'mysql') {
    const { one } = require('../../backend/db/mysql');
    await one('SELECT 1 AS ok');
    return;
  }
  if (which === 'mongo') {
    const mongo = require('../../backend/db/mongo');
    const db = await mongo.connect();
    await db.command({ ping: 1 });
    return;
  }
  throw new Error(`unknown service "${which}" (use mysql or mongo)`);
}

(async () => {
  let attempt = 0;
  for (;;) {
    attempt += 1;
    try {
      await probe();
      console.log(`[wait-for] ${which} answered after ${attempt} attempt(s)`);
      process.exit(0);
    } catch (err) {
      if (Date.now() >= deadline) {
        console.error(`[wait-for] ${which} did not answer within ${timeoutMs}ms: ${err.message}`);
        process.exit(1);
      }
      if (attempt === 1 || attempt % 5 === 0) {
        console.log(`[wait-for] ${which} not ready yet (${err.code || err.message}), retrying`);
      }
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }
})();
