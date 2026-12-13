'use strict';
const crypto = require('crypto');
const { one, query } = require('../db/mysql');
const { ApiError } = require('../lib/http');

const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');

async function resolveUser(req) {
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) return null;
  const token = match[1].trim();
  // The static frontend can mint client-side "simulated-token-*" sessions when offline.
  // Those are not server sessions and never authenticate here.
  if (!token || token.startsWith('simulated-token-')) return null;
  const row = await one(
    `SELECT u.* FROM app_sessions s JOIN app_users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > NOW() LIMIT 1`,
    [sha256(token)]
  );
  if (!row) return null;
  /* A session is only good while its account is active, and a status this server cannot read is
     refused rather than assumed. The login handler carries the long note; the short version is
     that defaulting to 'active' here is how a missing column became a way past a suspension. */
  const status = row.status === undefined || row.status === null ? '' : String(row.status).trim().toLowerCase();
  if (status !== 'active') return null;
  const scopes = (await query('SELECT scope FROM admin_scopes WHERE account_id = ?', [row.id])).map((r) => r.scope);
  return { ...row, scopes, token };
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

module.exports = { resolveUser, optionalAuth, requireAuth, requireRole, requireScope, sha256 };
