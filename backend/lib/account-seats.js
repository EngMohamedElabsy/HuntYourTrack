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

/** The five documented seats, lowercased once. */
const SEAT_EMAILS = DEMO_ACCOUNTS.map((account) => String(account.email).trim().toLowerCase());

/** The seats this database is said to hold, when the caller did not pass them. */
function heldFrom(missing) {
  const absent = new Set(missing || []);
  return SEAT_EMAILS.filter((email) => !absent.has(email));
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
 * The line a start prints about the accounts it found, or null when it found no demo seat at all.
 *
 * It names the seats that are there and nothing else: not the ones that are missing, and no command
 * to run. A terminal is read in passing, and the person who needs an administrator has one by the
 * time this line is printed (backend/server.js creates it above this). What a missing seat needs is
 * a short sentence in a terminal, not a paragraph, and never a paragraph on the sign-in card.
 *
 * @param {{total: number, missing: string[], held?: string[]}} facts
 * @returns {string|null}
 */
function startupLine({ total, missing, held }) {
  if (!Number(total)) return null;
  const present = Array.isArray(held) ? held : heldFrom(missing || []);
  /* The real total, because that is the number a person compares against what they expect to have
     made. The seats are named beside it; nothing is said about the ones that are not there. */
  return present.length
    ? `[startup] ${Number(total)} account(s); demo seats present: ${present.join(', ')}`
    : `[startup] ${Number(total)} account(s); no demo seat present`;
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
  SEAT_EMAILS,
  splitSeats, startupLine, readSeats,
};
