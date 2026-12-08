'use strict';
/**
 * The username an account is keyed by.
 *
 * One account, one username, and every account has one: `accounts.username` is
 * NOT NULL with a unique index, so this is the only place that decides what a
 * new account's username is. Nothing invents a display name here; the person's
 * name stays in full_name, and the username is the handle that comes from the
 * address they registered with.
 *
 * The rule: the email's local part, lowercased, with anything outside
 * [a-z0-9._-] dropped ('Mohamed.Elabsy+web@x' -> 'mohamed.elabsyweb'). If that
 * leaves nothing, the username is 'user'. If the result is taken, the next free
 * 'name-2', 'name-3' ... wins, so two people called mohamed can both register.
 */
const { one } = require('../db/mysql');

function usernameFromEmail(email) {
  const local = String(email || '').split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '');
  return local.slice(0, 56) || 'user';
}

/** The username this email should get, checked against the accounts table. */
async function uniqueUsername(email) {
  const base = usernameFromEmail(email);
  for (let n = 1; n <= 50; n += 1) {
    const candidate = n === 1 ? base : `${base}-${n}`;
    // eslint-disable-next-line no-await-in-loop
    if (!(await one('SELECT id FROM accounts WHERE username = ? LIMIT 1', [candidate]))) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

module.exports = { usernameFromEmail, uniqueUsername };
