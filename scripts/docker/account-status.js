'use strict';
/**
 * What accounts this database holds, said out loud, and never a gate.
 *
 * The container entrypoint runs this after `ensure-admin`, for the state a green run can still be in:
 * a volume that already holds the catalogue is "already seeded" to scripts/docker/needs-seed.js, which
 * decides from the catalogue alone, so a database whose accounts are missing never gets its demo
 * seats back on a `docker compose up`. Re-seeding a database somebody is using is worse than saying
 * what is missing, so this prints and exits 0 whatever it finds.
 *
 *   [accounts] 5 account(s), all 5 demo seats present
 *   [accounts] AUTH_DEMO_SEATS_MISSING: this database has accounts in it, but not these demo seats: ...
 *   [accounts] could not read the account table: ER_NO_SUCH_TABLE
 *
 * The sentences come from backend/lib/account-seats.js, which the start and the health endpoint use
 * too, so all three say the same thing about the same state.
 */

const mysql = require('../../backend/db/mysql');
const { readSeats } = require('../../backend/lib/account-seats');

async function main() {
  try {
    const seats = await readSeats({ one: mysql.one, all: mysql.queryAll });
    /* One line, and only what is there. The start already prints the same line, and neither says
       anything about a seat that is missing or a command to run: that belongs in a document, not in
       the console a person reads on every boot. */
    if (seats.held.length) {
      console.log(`[accounts] ${seats.total} account(s); demo seats present: ${seats.held.join(', ')}`);
    } else {
      console.log(`[accounts] ${seats.total} account(s); no demo seat present`);
    }
  } catch (err) {
    /* The table may not exist yet on a database whose migrations are the next step. Say what could
     * not be read and carry on: this step reports, it does not decide whether the stack may start. */
    console.log(`[accounts] could not read the account table: ${err && err.code ? err.code : 'unknown error'}`);
  }
}

main().then(
  () => process.exit(0),
  () => process.exit(0),
);
