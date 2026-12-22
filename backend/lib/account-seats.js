'use strict';
/**
 * Which of the documented demo seats a database holds, and what to say when one is missing.
 *
 * Two states look identical from a browser and are not the same fault:
 *
 *   the table is empty              every password is refused, and the reason is the whole database
 *   the table has rows, but not
 *   the five seats the docs name    every password for those addresses is refused, and the reason
 *                                   is that the seat was never created
 *
 * The second is the quieter one and the one a person meets after a seed that ran without
 * SEED_DEMO_ADMIN: `student@huntyourtrack.local` with the documented password answers "Invalid
 * email or password", which is exactly what a typo answers, and the address is not the problem.
 *
 * This module decides the words for both, from the facts, so the start, the health endpoint and the
 * sign-in card print one sentence each rather than three copies of it, and so a test can hold the
 * sentences without a database. The five addresses come from backend/seed/demo-accounts.js, which is
 * the one list the seed creates rows from; naming them discloses nothing, because the same file is
 * in the repository and the same table is in docs/reference/run-locally.md.
 *
 * Every other address stays generic: this module never reports whether a real person's address has
 * an account.
 */

const { DEMO_ACCOUNTS } = require('../seed/demo-accounts');
const { NO_ACCOUNTS_MESSAGE } = require('./signin-refusal');

/** The five documented seats, lowercased once. */
const SEAT_EMAILS = DEMO_ACCOUNTS.map((account) => String(account.email).trim().toLowerCase());

/** The seat that opens the admin console, from the one list the seed creates rows from. */
const ADMIN_SEAT = DEMO_ACCOUNTS.find((account) => account.role === 'admin') || null;
const ADMIN_EMAIL = ADMIN_SEAT ? String(ADMIN_SEAT.email).trim().toLowerCase() : '';

/* The command that creates the administrator and nothing else.
 *
 * It used to be `npm run seed` for every missing seat, and that advice was wrong in the one case a
 * person actually meets on a laptop: a database seeded without SEED_DEMO_ADMIN holds every other
 * seat and no administrator, so the answer sent them to a full re-seed - fifty seconds that rewrite
 * the whole catalogue - to add one account. create-admin writes one row, its permissions and one
 * line in the Mongo event log, and no catalogue table at all. */
const ADMIN_COMMAND = ADMIN_SEAT
  ? `node backend/seed/create-admin.js --email ${ADMIN_SEAT.email} --name "${ADMIN_SEAT.full_name}"`
  : 'node backend/seed/create-admin.js --email <address> --name "<name>"';

/** What that command does, including the one surprise it can spring on an address that exists. */
const ADMIN_COMMAND_NOTE = 'set ADMIN_PASSWORD first (8 characters or more) or it prints a password it generated; '
  + 'it writes that one account and its permissions and no catalogue table, and if the address is already '
  + 'an account with another role it promotes it to administrator and resets its password';

const SEED_COMMAND = 'npm run seed (add SEED_DEMO_ADMIN=true and ADMIN_PASSWORD to create the administrator too)';

/** The same command, for an administrator that is not the documented demo address. */
const ADMIN_COMMAND_OTHER = 'node backend/seed/create-admin.js --email <another address> --name "<name>"';

/** The seats this database is said to hold, when the caller did not pass them. */
function heldFrom(missing) {
  const absent = new Set(missing || []);
  return SEAT_EMAILS.filter((email) => !absent.has(email));
}

/** The sentences for the seats that are missing, split by which command creates each one. */
function repairAdvice(absent, admins = 0) {
  const adminMissing = Boolean(ADMIN_EMAIL) && absent.indexOf(ADMIN_EMAIL) >= 0;
  const others = absent.filter((email) => email !== ADMIN_EMAIL);
  const parts = [];
  if (adminMissing && admins > 0) {
    /* The console already has an administrator, so nothing is broken and nothing needs creating: a
       second root administrator is refused by the database itself (one head, uq_accounts_single_root),
       and promoting or resetting the account that exists is the one thing this must not advise. */
    parts.push('This database already holds an administrator, so there is nothing to create for the console: '
      + `sign in with it. An administrator under another address is added with \`${ADMIN_COMMAND_OTHER}\` - ${ADMIN_COMMAND_NOTE}.`);
  } else if (adminMissing) {
    parts.push(`Create the administrator only with \`${ADMIN_COMMAND}\` - ${ADMIN_COMMAND_NOTE}.`);
  }
  if (others.length) {
    parts.push(adminMissing
      ? `The other seats come from ${SEED_COMMAND}, which re-writes the catalogue as well.`
      : `Create them with ${SEED_COMMAND}.`);
  }
  return parts.join(' ');
}

/**
 * Which of the documented seats the given addresses include.
 *
 * @param {string[]} present the addresses the database returned
 * @returns {{held: string[], missing: string[]}}
 */
function splitSeats(present) {
  const found = new Set((present || []).map((email) => String(email === undefined || email === null ? '' : email).trim().toLowerCase()));
  return {
    held: SEAT_EMAILS.filter((email) => found.has(email)),
    missing: SEAT_EMAILS.filter((email) => !found.has(email)),
  };
}

/**
 * What a page should say before anybody types, or null when there is nothing to say.
 *
 * `held` names the seats that are there. Without it a person reads "4 accounts, but not this one"
 * and cannot tell whether their own account survived; with it the sentence says which seats the
 * database does hold, and the count stops being the only clue.
 *
 * @param {{total: number, missing: string[], held?: string[], admins?: number}} facts
 * @returns {{code: string, message: string}|null}
 */
function seatsNotice({ total, missing, held, admins = 0 }) {
  const absent = missing || [];
  if (!Number(total)) {
    return { code: 'AUTH_NO_ACCOUNTS', message: NO_ACCOUNTS_MESSAGE };
  }
  if (!absent.length) return null;
  const present = Array.isArray(held) ? held : heldFrom(absent);
  const holdsLine = present.length
    ? `It does hold these demo seats: ${present.join(', ')}. `
    : '';
  return {
    code: 'AUTH_DEMO_SEATS_MISSING',
    message: `This database has accounts in it, but not these demo seats: ${absent.join(', ')}. `
      + holdsLine
      + 'Signing in with one of them is refused whatever the password, because the seat was never created. '
      + repairAdvice(absent, admins),
  };
}

/**
 * The line a start prints about the same state, or null. One line: a terminal is read in passing.
 *
 * It names the seats that are there as well as the ones that are not, because "holds 4 accounts but
 * not this one" leaves a reader unable to tell whether their own account survived, and the seats it
 * names are the documented demo addresses only - never anybody else's.
 *
 * @param {{total: number, missing: string[], held?: string[], admins?: number}} facts
 * @returns {string|null}
 */
function startupLine({ total, missing, held, admins = 0 }) {
  const absent = missing || [];
  if (!Number(total) || !absent.length) return null;
  const present = Array.isArray(held) ? held : heldFrom(absent);
  const holds = present.length
    ? `This database holds ${Number(total)} account(s), including these demo seats: ${present.join(', ')}. `
    : `This database holds ${Number(total)} account(s), none of them a documented demo seat. `;
  return `[startup] ${holds}Not the demo seats: ${absent.join(', ')}. `
    + `Signing in with one of those addresses is refused whatever the password. ${repairAdvice(absent, admins)}`;
}

/**
 * Read both facts with the queries the caller already has, so this module owns no connection.
 *
 * @param {{one: Function, all: Function}} query the MySQL helpers
 * @returns {Promise<{total: number, held: string[], missing: string[]}>}
 */
async function readSeats({ one, all }) {
  const row = await one('SELECT COUNT(*) AS c FROM app_users');
  const total = Number(row && row.c) || 0;
  if (!total) return { total: 0, held: [], missing: SEAT_EMAILS.slice(), admins: 0 };
  const adminsRow = await one("SELECT COUNT(*) AS c FROM app_users WHERE role = 'admin'");
  const admins = Number(adminsRow && adminsRow.c) || 0;
  const placeholders = SEAT_EMAILS.map(() => '?').join(',');
  const rows = await all(`SELECT email FROM app_users WHERE email IN (${placeholders})`, SEAT_EMAILS);
  const { held, missing } = splitSeats((rows || []).map((r) => r.email));
  return { total, held, missing, admins };
}

module.exports = {
  SEAT_EMAILS, ADMIN_EMAIL, ADMIN_COMMAND, ADMIN_COMMAND_NOTE, SEED_COMMAND,
  splitSeats, seatsNotice, startupLine, readSeats,
};
