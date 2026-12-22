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

const SEED_COMMAND = 'npm run seed (add SEED_DEMO_ADMIN=true and ADMIN_PASSWORD to create the administrator too)';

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
 * @param {{total: number, missing: string[]}} facts
 * @returns {{code: string, message: string}|null}
 */
function seatsNotice({ total, missing }) {
  const absent = missing || [];
  if (!Number(total)) {
    return { code: 'AUTH_NO_ACCOUNTS', message: NO_ACCOUNTS_MESSAGE };
  }
  if (!absent.length) return null;
  return {
    code: 'AUTH_DEMO_SEATS_MISSING',
    message: `This database has accounts in it, but not these demo seats: ${absent.join(', ')}. `
      + 'Signing in with one of them is refused whatever the password, because the seat was never created. '
      + `Create them with ${SEED_COMMAND}.`,
  };
}

/**
 * The line a start prints about the same state, or null. One line: a terminal is read in passing.
 *
 * @param {{total: number, missing: string[]}} facts
 * @returns {string|null}
 */
function startupLine({ total, missing }) {
  const absent = missing || [];
  if (!Number(total) || !absent.length) return null;
  return `[startup] this database holds ${Number(total)} account(s), but not the demo seats: ${absent.join(', ')}. `
    + `Signing in with one of those addresses is refused whatever the password. Create them with ${SEED_COMMAND}.`;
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
  if (!total) return { total: 0, held: [], missing: SEAT_EMAILS.slice() };
  const placeholders = SEAT_EMAILS.map(() => '?').join(',');
  const rows = await all(`SELECT email FROM app_users WHERE email IN (${placeholders})`, SEAT_EMAILS);
  const { held, missing } = splitSeats((rows || []).map((r) => r.email));
  return { total, held, missing };
}

module.exports = { SEAT_EMAILS, SEED_COMMAND, splitSeats, seatsNotice, startupLine, readSeats };
