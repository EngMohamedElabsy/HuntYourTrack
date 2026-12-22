'use strict';
/**
 * What a refused sign-in says, and what it writes to the log.
 *
 * Two refusals look identical in a browser: an address with no account, and a password that does not
 * match. That is deliberate - a different answer would tell anyone which addresses are registered -
 * so the person signing in, and the person reading the terminal, both got "Invalid email or
 * password" and nothing else. On a laptop the first of those is usually not about the address at
 * all: it is a database that was migrated and never seeded, and every password is refused.
 *
 * This module decides the sentence for each case, so the route stays a route and a test can hold the
 * words without a database:
 *
 *   no account, and the account table is empty  -> AUTH_NO_ACCOUNTS, with the command that fixes it
 *   no account, and other accounts exist        -> AUTH_BAD_CREDENTIALS, generic
 *   account exists, password wrong              -> AUTH_BAD_CREDENTIALS, generic
 *
 * The empty-database case leaks nothing about the address that was typed: it is a fact about the
 * whole database, true for every address, and it is the one case where a generic sentence costs the
 * reader an afternoon.
 */

const NO_ACCOUNTS_MESSAGE = 'This database has no accounts in it yet.';

const NO_ACCOUNTS_ADVICE = 'create them: npm run seed (add SEED_DEMO_ADMIN=true and ADMIN_PASSWORD to create the administrator too), or npm run create-admin';

/**
 * @param {object} options
 * @param {'no-account'|'wrong-password'} options.reason which check refused
 * @param {string} options.email the address as it was typed, lowercased
 * @param {boolean} options.anyAccount whether the account table holds at least one row
 * @returns {{code: string, message: string, detail: string, log: string[]}}
 */
function refusalFor({ reason, email, anyAccount }) {
  if (reason === 'no-account' && !anyAccount) {
    return {
      code: 'AUTH_NO_ACCOUNTS',
      message: NO_ACCOUNTS_MESSAGE,
      detail: 'no-account',
      log: [`sign-in refused: this database has no accounts at all, so ${email} is not the problem.`, NO_ACCOUNTS_ADVICE],
    };
  }
  if (reason === 'no-account') {
    return {
      code: 'AUTH_BAD_CREDENTIALS',
      message: 'Invalid email or password.',
      /* Which of the two it was. The route hands this to the browser outside production only, where
         the person signing in is the person running the database and "no account with that email"
         saves them an evening. In production the answer stays the generic one, because a public page
         must not say which addresses exist. */
      detail: 'no-account',
      log: [`sign-in refused: no account with the address ${email}`],
    };
  }
  return {
    code: 'AUTH_BAD_CREDENTIALS',
    message: 'Invalid email or password.',
    detail: 'wrong-password',
    log: [`sign-in refused: wrong password for ${email}`],
  };
}

module.exports = { refusalFor, NO_ACCOUNTS_MESSAGE, NO_ACCOUNTS_ADVICE };
