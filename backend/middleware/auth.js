'use strict';
const crypto = require('crypto');
const { one, query } = require('../db/mysql');
const { ApiError } = require('../lib/http');

const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');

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

async function resolveUser(req) {
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) return null;
  /* The API reads the Authorization header and nothing else. The session cookie
     (lib/session-cookie.js) is the page gate's carrier; accepting it here would turn every
     cross-site request into a credentialed one. tests/page-gate.test.js holds this. */
  return resolveToken(match[1]);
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
  resolveUser(req)
    .then((user) => {
      if (!user) throw new ApiError(401, 'Authentication required.');
      req.user = user;
      next();
    })
    .catch(next);
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(new ApiError(401, 'Authentication required.'));
    if (!roles.includes(req.user.role)) return next(new ApiError(403, `Requires role: ${roles.join(' or ')}`));
    next();
  };
}

/* An admin may do a thing only when a row grants it. An admin holding no scopes holds no
 * permission: the empty list is refused, never read as "all of them". The console grants its
 * seven scopes at creation (lib/admin-scopes.js), so an empty list means something went wrong
 * with the grant, and the safe answer to that is no. */
function requireScope(scope) {
  return (req, res, next) => {
    if (!req.user) return next(new ApiError(401, 'Authentication required.'));
    if (req.user.role !== 'admin') return next(new ApiError(403, 'Requires an admin account.'));
    const held = Array.isArray(req.user.scopes) ? req.user.scopes : [];
    if (!held.includes(scope)) return next(new ApiError(403, `Requires admin scope: ${scope}`));
    next();
  };
}

module.exports = { resolveToken, resolveUser, optionalAuth, requireAuth, requireRole, requireScope, sha256 };
