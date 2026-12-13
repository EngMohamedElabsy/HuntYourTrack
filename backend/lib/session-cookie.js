'use strict';
/**
 * The page gate's cookie: one more carrier for the session, and only for the page gate.
 *
 * The session is a bearer token the front end keeps in localStorage and attaches to fetch calls.
 * A browser navigation is not a fetch, so it carries no Authorization header, and a document
 * request to a role's page arrived with nothing that identified the reader. This cookie is that
 * carrier: it is set beside the token at sign-in, cleared at sign-out, and read by
 * middleware/page-gate.js and by nothing else.
 *
 * The API does NOT accept it. backend/middleware/auth.js resolves a request from the
 * Authorization header only, so a cross-site request that rides the cookie gains nothing: there is
 * no endpoint that will act on it. tests/page-gate.test.js asserts that, because it is the
 * property a later "simplification" would quietly remove.
 */
const env = require('../config/env');

const COOKIE_NAME = 'hyt_session';

/** The cookie's value for this request, or '' when it is absent or unreadable. */
function readCookie(req, name = COOKIE_NAME) {
  const raw = req && req.headers ? req.headers.cookie : '';
  if (!raw) return '';
  for (const part of String(raw).split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    const value = part.slice(eq + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch (err) {
      return value;
    }
  }
  return '';
}

/* Secure everywhere except a plain-http development request. A Secure cookie is not stored from
   http://localhost by every browser, and a sign-in that silently keeps no cookie would send the
   local demo into a redirect loop; production and any https request always get it. */
function secureFor(req) {
  if (String(env.nodeEnv).toLowerCase() === 'production') return true;
  const proto = String((req && req.headers && req.headers['x-forwarded-proto']) || '').split(',')[0].trim();
  return !!(req && req.secure) || proto === 'https';
}

function ttlSeconds() {
  const ttl = Number(env.auth && env.auth.ttlSeconds);
  return Number.isFinite(ttl) && ttl > 0 ? ttl : 604800;
}

function attributes(req, maxAge) {
  const parts = ['Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAge}`];
  if (secureFor(req)) parts.push('Secure');
  return parts.join('; ');
}

/** Set the session cookie beside the token a sign-in just issued. */
function setSessionCookie(req, res, token) {
  if (!token || !res || typeof res.append !== 'function') return;
  res.append('Set-Cookie', `${COOKIE_NAME}=${encodeURIComponent(token)}; ${attributes(req, ttlSeconds())}`);
}

/** Clear it. Sign-out ends the session server-side as well; this is the browser's copy. */
function clearSessionCookie(req, res) {
  if (!res || typeof res.append !== 'function') return;
  const parts = attributes(req, 0).replace('Max-Age=0', 'Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT');
  res.append('Set-Cookie', `${COOKIE_NAME}=; ${parts}`);
}

module.exports = { COOKIE_NAME, readCookie, setSessionCookie, clearSessionCookie, secureFor };
