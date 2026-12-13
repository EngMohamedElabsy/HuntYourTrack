'use strict';
/**
 * Which password a demo seat gets, and whether an existing one may be overwritten.
 *
 * The seed used to leave an existing demo account alone, password included. A database seeded once
 * with a different DEMO_PASSWORD therefore kept that old hash forever: the password the repository
 * and the demo script publish stopped working, and the failure looked like a bad login rather than a
 * stale hash. Outside production the seed now puts the demo seats back on the documented password.
 *
 * Outside production has to be said out loud. An unset NODE_ENV is not a statement about where this
 * is running - it is the state of a container that forgot to set it - so treating it as a laptop
 * would let a deployment reset its demo passwords to a value printed in the repository. The reset
 * therefore needs an explicit non-production signal (development, test or local); anything else,
 * including unset, never overwrites a password.
 *
 * Creating a seat is the other decision. With no DEMO_PASSWORD, production generates one and prints
 * it once; a laptop keeps the documented constant, which is what makes `npm run seed` hand out a
 * login the reader already knows. An unset NODE_ENV keeps that documented constant for creation, so
 * the documented local flow still works - the exposure that leaves is the creation path, and it is
 * the one #2128's resolver owns.
 */
const crypto = require('node:crypto');

const DOCUMENTED = 'HuntYourTrack2026!';
const NON_PRODUCTION_ENVS = ['development', 'test', 'local'];

function generate() {
  return crypto.randomBytes(12).toString('base64url');
}

function demoPasswordPlan(env = process.env, generatePassword = generate) {
  const raw = String(env.NODE_ENV || '').trim().toLowerCase();
  const isProduction = raw === 'production';
  const explicitNonProduction = NON_PRODUCTION_ENVS.includes(raw);
  const set = String(env.DEMO_PASSWORD || '').length > 0;
  const value = set
    ? String(env.DEMO_PASSWORD)
    : (isProduction ? generatePassword() : DOCUMENTED);
  const why = set
    ? 'from DEMO_PASSWORD'
    : (isProduction ? 'generated for this run: DEMO_PASSWORD was not set' : 'the documented demo password');
  return { value, set, isProduction, explicitNonProduction, allowReset: explicitNonProduction, why };
}

module.exports = { demoPasswordPlan, DOCUMENTED, NON_PRODUCTION_ENVS };
