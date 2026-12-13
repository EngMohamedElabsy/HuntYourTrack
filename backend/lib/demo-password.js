'use strict';
/**
 * The password the seeded demo accounts get.
 *
 * WHY THIS IS NOT A CONSTANT. The demo seats are real accounts in a real database, and the password
 * they were given lived in the repository: `docker-compose.yml` defaulted `DEMO_PASSWORD` to it, and
 * the seed fell back to it. A deployment that never set the variable therefore shipped two accounts
 * whose password anyone reading the repository knows. The development default survives for a laptop,
 * where the whole point is that `npm run seed` gives you a login you already know; a deployment gets
 * a password generated at seed time and printed once, in the output the seed already prints.
 *
 * The decision is a pure function of the environment, so it is tested without a database.
 */
const crypto = require('crypto');

/** The value `npm run seed` on a laptop has always produced, and what docs/run-locally.md names. */
const DEVELOPMENT_DEMO_PASSWORD = 'HuntYourTrack2026!';

/** 12 random bytes as 16 url-safe characters: long enough that nobody guesses it from the logs. */
function generate() {
  return crypto.randomBytes(12).toString('base64url');
}

/**
 * @param {Record<string, string|undefined>} environment
 * @returns {{password: string, generated: boolean, reason: string}}
 */
function resolveDemoPassword(environment = process.env) {
  const given = String(environment.DEMO_PASSWORD || '').trim();
  if (given) {
    return { password: given, generated: false, reason: 'DEMO_PASSWORD was set' };
  }
  const production = String(environment.NODE_ENV || '').trim().toLowerCase() === 'production';
  if (production) {
    /* Generated rather than refused: a demo stack that cannot seed is not useful, and the value is
       printed by the seed itself, so the person running it can still sign in. */
    return { password: generate(), generated: true, reason: 'DEMO_PASSWORD was not set, so this run generated one' };
  }
  return { password: DEVELOPMENT_DEMO_PASSWORD, generated: false, reason: 'the development default' };
}

module.exports = { resolveDemoPassword, generate, DEVELOPMENT_DEMO_PASSWORD };
