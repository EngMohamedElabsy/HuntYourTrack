'use strict';
/**
 * Exit 0 when the database still needs the catalogue seeded, 1 when it is already
 * seeded. Used by the container entrypoint so a second `docker compose up` does
 * not re-run the seed (the seed itself is idempotent either way).
 */
const { one } = require('../backend/db/mysql');

(async () => {
  try {
    const row = await one('SELECT COUNT(*) AS c FROM courses');
    process.exit(Number(row.c) === 0 ? 0 : 1);
  } catch (err) {
    // no table yet, or no connection: the entrypoint runs migrate first, so treat
    // anything unreadable as "needs seeding" rather than skipping it
    console.log(`[needs-seed] ${err.code || err.message}`);
    process.exit(0);
  }
})();
