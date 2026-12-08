'use strict';
/**
 * Bearer token minting.
 *
 * The token is a signed, three-segment value (HS256 over a random id), which is
 * the shape the original API issued. It stays opaque in practice: the session
 * row is authoritative, and every request is looked up by sha256(token), so a
 * token with a valid signature but no session behind it authenticates nothing.
 */
const crypto = require('crypto');
const env = require('../config/env');

const b64url = (value) => Buffer.from(value).toString('base64url');

function mintToken() {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64url(JSON.stringify({
    jti: crypto.randomBytes(16).toString('hex'),
    iat: now,
    exp: now + env.auth.ttlSeconds,
  }));
  const signature = crypto
    .createHmac('sha256', env.auth.secret)
    .update(`${header}.${payload}`)
    .digest('base64url');
  return `${header}.${payload}.${signature}`;
}

module.exports = { mintToken };
