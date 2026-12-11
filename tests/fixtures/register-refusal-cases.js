'use strict';
/**
 * The registration refusals, as one table, for every implementation that answers
 * POST /auth/register: the API router, the lite router, and the demo session the static build
 * runs in the browser.
 *
 *   status + error  the answer, word for word. Two backends that answer the same request
 *                   differently let a client tell which one it reached, and a demo that answers
 *                   differently from the server is a demo that lies to whoever is looking at it.
 *   name            what went wrong before this table existed, so the next person reads the bug
 *                   and not just the expectation.
 *
 * Each body is built per run, because the address has to be fresh: a fixed one would be taken by
 * the first run against a store that survives it.
 */
const CASES = [
  {
    name: 'an administrator is refused on authorization, not on syntax',
    body: (email) => ({ name: 'Attacker Admin', email, password: 'Password123!', role: 'admin' }),
    status: 403,
    error: 'Admin accounts can only be provisioned by an existing admin.',
  },
  {
    /* A provider seat says "we are Coursera". Anyone can type that into a public form, so the role
       is refused on authorization in all three implementations, and a seat is provisioned by an
       administrator instead. */
    name: 'a provider seat is refused on authorization, never self-registered',
    body: (email) => ({ name: 'Provider Seat', email, password: 'Password123!', role: 'provider' }),
    status: 403,
    error: 'Provider accounts can only be provisioned by an existing admin.',
  },
  {
    name: 'a role the product does not have is refused, never quietly downgraded to student',
    body: (email) => ({ name: 'Invalid Role', email, password: 'Password123!', role: 'superadmin' }),
    status: 400,
    error: 'Invalid role specified.',
  },
  {
    name: 'a missing name is refused, never invented from the address',
    body: (email) => ({ email, password: 'Password123!', role: 'student' }),
    status: 400,
    error: 'Your name is required.',
  },
  {
    name: 'a name past the limit is refused',
    body: (email) => ({ name: 'n'.repeat(121), email, password: 'Password123!', role: 'student' }),
    status: 400,
    error: 'Name must be 120 characters or fewer.',
  },
  {
    name: 'an empty address is refused with the address sentence, not a combined one',
    body: () => ({ name: 'No Address', email: '', password: 'Password123!', role: 'student' }),
    status: 400,
    error: 'A valid email address is required.',
  },
  {
    name: 'a short password is refused with the password sentence',
    body: (email) => ({ name: 'Short Password', email, password: 'short', role: 'student' }),
    status: 400,
    error: 'Password must be at least 8 characters.',
  },
  {
    /* Two things wrong at once. Which one is answered first is part of the contract: the role is
       decided before the fields are inspected in all three implementations, so a caller cannot
       read the order to work out which backend it reached. */
    name: 'a request wrong in two ways is answered on the role, in every implementation',
    body: () => ({ name: 'Double Fault', email: 'not-an-email', password: 'Password123!', role: 'superadmin' }),
    status: 400,
    error: 'Invalid role specified.',
  },
];

module.exports = { CASES };
