'use strict';
const crypto = require('crypto');
const { one, query } = require('../db/mysql');
const { fail } = require('../lib/http');
const { SESSION_REASONS } = require('../lib/failures');

const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');

/* The token on the request, or the empty string. The API reads the Authorization header and
 * nothing else: the session cookie (lib/session-cookie.js) is the page gate's carrier, and
 * accepting it here would turn every cross-site request into a credentialed one.
 * tests/page-gate.test.js holds this. */
function bearerOf(req) {
  const header = (req && req.headers && req.headers.authorization) || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match ? String(match[1]).trim() : '';
}

/* Resolve one token to its account, or null. This is the only place a bearer token becomes a
 * user, and it is used by two callers: `resolveUser` below for API requests, and the page gate
 * (middleware/page-gate.js), which reads its token from the session cookie instead of the header.
 *
 * `withScopes: false` skips the second query. A page gate needs the role and the account's status
 * and nothing else; the console's per-section permissions are enforced per endpoint, not by which
 * document was served.
 */
async function resolveToken(token, options = {}) {
  const clean = typeof token === 'string' ? token.trim() : '';
  // The static frontend can mint client-side "simulated-token-*" sessions when offline.
  // Those are not server sessions and never authenticate here.
  if (!clean || clean.startsWith('simulated-token-')) return null;
  const row = await one(
    `SELECT u.* FROM app_sessions s JOIN app_users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > NOW() LIMIT 1`,
    [sha256(clean)]
  );
  if (!row) return null;
  /* A session is only good while its account is active, and a status this server cannot read is
     refused rather than assumed. The login handler carries the long note; the short version is
     that defaulting to 'active' here is how a missing column became a way past a suspension. */
  const status = row.status === undefined || row.status === null ? '' : String(row.status).trim().toLowerCase();
  if (status !== 'active') return null;
  const scopes = options.withScopes === false
    ? []
    : (await query('SELECT scope FROM admin_scopes WHERE account_id = ?', [row.id])).map((r) => r.scope);
  return { ...row, scopes, token: clean };
}

/**
 * Why a token did not resolve, as a catalogue code.
 *
 * WHY THIS EXISTS. `resolveToken` answers one thing - a user or null - and that answer used to be
 * the whole story: every refused token got "Authentication required.", so an expired session and a
 * suspended account and a hand-made string all read the same, and the person holding a token that
 * had simply timed out was told to authenticate as though they never had. The code now says which
 * one it is, and each sentence says what to do about it.
 *
 * This runs only on the failure path, after resolveToken has already answered null, so a working
 * request pays nothing for it. It answers UNKNOWN rather than throwing when the row it needs is
 * unreadable: a database that is down has its own answer from the error handler, and this must not
 * be the thing that hides it.
 */
async function explainToken(token) {
  const clean = typeof token === 'string' ? token.trim() : '';
  if (!clean || clean.startsWith('simulated-token-')) return SESSION_REASONS.unknown;
  let row;
  try {
    row = await one(
      `SELECT s.revoked_at, s.expires_at, u.status
         FROM app_sessions s LEFT JOIN app_users u ON u.id = s.user_id
        WHERE s.token_hash = ? LIMIT 1`,
      [sha256(clean)]
    );
  } catch (err) {
    return SESSION_REASONS.unknown;
  }
  if (!row) return SESSION_REASONS.unknown;
  if (row.revoked_at) return SESSION_REASONS.revoked;
  const expires = row.expires_at instanceof Date ? row.expires_at.getTime() : Date.parse(row.expires_at);
  if (Number.isFinite(expires) && expires <= Date.now()) return SESSION_REASONS.expired;
  const status = row.status === undefined || row.status === null ? '' : String(row.status).trim().toLowerCase();
  if (status !== 'active') return SESSION_REASONS.inactive;
  /* A live, unexpired, unrevoked session for an active account that resolveToken refused: the only
   * way here is a second query that has already stopped agreeing with the first, which is worth a
   * sentence of its own rather than a guess. */
  return SESSION_REASONS.unknown;
}

/** The refusal for a request whose token did not resolve. */
async function refusalFor(token) {
  const code = await explainToken(token);
  return fail(code);
}

async function resolveUser(req) {
  const token = bearerOf(req);
  if (!token) return null;
  return resolveToken(token);
}

function optionalAuth(req, res, next) {
  resolveUser(req)
    .then((user) => {
      if (user) req.user = user;
      next();
    })
    .catch(next);
}

function requireAuth(req, res, next) {
  /* A request that carries no credential is not a session that failed. It answers AUTH_REQUIRED, and
   * the person reading it is told to sign in rather than told their token is not one of ours.
   *
   * It used to be handed to refusalFor('') like any other refused token, and that can only answer
   * "unknown", so a caller who never sent a header and a caller who sent a token this server never
   * issued were told the same thing under the same code. The catalogue keeps those two apart
   * (AUTH_REQUIRED and AUTH_SESSION_UNKNOWN) and the guard now does too. A token that was sent and
   * did not resolve still goes through refusalFor, which says which of the four reasons it was. */
  const token = bearerOf(req);
  if (!token) return next(fail('AUTH_REQUIRED'));
  resolveUser(req)
    .then(async (user) => {
      if (!user) throw await refusalFor(token);
      req.user = user;
      next();
    })
    .catch(next);
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(fail('AUTH_REQUIRED'));
    if (!roles.includes(req.user.role)) {
      /* The sentence names the role that would work, because "Forbidden" tells a person holding the
       * wrong account nothing they can act on. */
      return next(fail('FORBIDDEN_ROLE',
        `This action belongs to ${roles.join(' or ')}, and this account is signed in as ${req.user.role}.`));
    }
    next();
  };
}

/* An admin may do a thing only when a row grants it. An admin holding no scopes holds no
 * permission: the empty list is refused, never read as "all of them". The console grants its
 * seven scopes at creation (lib/admin-scopes.js), so an empty list means something went wrong
 * with the grant, and the safe answer to that is no. */
function requireScope(scope) {
  return (req, res, next) => {
    if (!req.user) return next(fail('AUTH_REQUIRED'));
    if (req.user.role !== 'admin') {
      return next(fail('FORBIDDEN_ROLE',
        `This action belongs to an administrator account, and this account is signed in as ${req.user.role}.`));
    }
    const held = Array.isArray(req.user.scopes) ? req.user.scopes : [];
    if (!held.includes(scope)) {
      return next(fail('FORBIDDEN_SCOPE',
        `This administrator seat does not include the ${scope} scope, which this action needs. The head administrator can add it.`));
    }
    next();
  };
}

module.exports = {
  resolveToken, explainToken, resolveUser, bearerOf, optionalAuth, requireAuth, requireRole, requireScope, sha256,
};
