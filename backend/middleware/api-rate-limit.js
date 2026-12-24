'use strict';
/**
 * One token bucket per client, in front of the API handlers.
 *
 * The API answered a client in a loop exactly as it answered everybody else, so one reader could
 * starve the rest. This is the counter that stops it, and it is the same counting strategy the
 * sign-in limiter already uses (backend/lib/rate-limit.js): a token bucket, not a window. A window
 * lets ten requests at 11:59:59 and ten at 12:00:00 through as twenty in a moment, because the
 * boundary is where the burst lands; a bucket holds `capacity` tokens, spends one per request and
 * refills continuously, so the burst is capped by the capacity and the sustained rate by the
 * refill, at every instant.
 *
 * One strategy in the product, not two: the sign-in path's buckets are that limiter's own numbers
 * over the same store, and this is the general one.
 *
 * Storage, stated rather than assumed: the buckets live in the process (a Map in
 * backend/lib/rate-limit.js). That is honest for the deployment that exists - one Node process -
 * and it is a lie for a multi-instance one, where each instance would count only its own share.
 * docs/api/contract.md §9 names the shared store that replaces it. Nothing else changes when it
 * does: this file asks the store for a verdict and never touches the Map.
 *
 * Exempt: the health and ping probes, and anything the operator turns off with RATE_LIMIT_OFF=1.
 * A liveness probe that can be rate limited is a page that reports the site down because the site
 * was busy.
 */

const crypto = require('crypto');
const rateLimit = require('../lib/rate-limit');
const failures = require('../lib/failures');

/* A reader browsing the site spends a handful of requests a page. A client in a loop spends
   hundreds a minute. 120 in a burst and 120 a minute after that separates the two without ever
   touching a person reading the catalogue. */
const LIMIT = { capacity: 120, refillPerMinute: 120 };

const EXEMPT = new Set(['/health', '/ping', '/health/detailed']);

/** Who is being counted: the account when the request carries one, the session when it carries a
 * token, the address otherwise.
 *
 * The first line of that was a claim this file could not keep: the router mounts it before any route
 * resolves a token, so req.user was never set here and every signed-in client was counted by its
 * address. One address therefore shared a single 120-a-minute bucket - a whole office behind one
 * NAT, and the page suite on one loopback address, which is how about fifty page cases came to fail
 * with 429 while the product was behaving exactly as designed. The token is what the request
 * actually carries at this point, so its hash gives each session its own bucket without a database
 * read on the way in; a session belongs to one account, which is what the sentence above means. */
function clientKey(req) {
    const user = req.user;
    if (user && (user.id || user.email)) return 'user:' + String(user.id || user.email).toLowerCase();
    const header = String(req.headers.authorization || '');
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (token) return 'token:' + crypto.createHash('sha256').update(token).digest('hex').slice(0, 32);
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    const address = forwarded || req.ip || (req.socket && req.socket.remoteAddress) || 'unknown';
    return 'client:' + address;
}

/**
 * Express middleware. Spends a token and answers 429 when there is none left.
 *
 * The refusal is the same envelope every other layer uses (backend/lib/failures.js), with the
 * Retry-After header a client is supposed to honour and the same number in the body, so a client
 * that reads the header and one that reads the body are told the same thing.
 */
function apiRateLimit(req, res, next) {
    if (process.env.RATE_LIMIT_OFF === '1') return next();
    const path = String(req.path || '');
    if (EXEMPT.has(path)) return next();

    const verdict = rateLimit.take(clientKey(req), LIMIT);
    res.setHeader('RateLimit-Limit', String(LIMIT.capacity));
    res.setHeader('RateLimit-Remaining', String(verdict.remaining));
    if (verdict.allowed) return next();

    res.setHeader('Retry-After', String(verdict.retryAfter));
    return res.status(429).json(failures.envelope({
        code: 'RATE_LIMITED',
        message: 'Too many requests. Wait ' + verdict.retryAfter + (verdict.retryAfter === 1 ? ' second' : ' seconds') + ', then try again.',
        source: 'backend/middleware/api-rate-limit.js',
        path: req.originalUrl || req.url,
        extra: { retryAfter: verdict.retryAfter, retryAfterSeconds: verdict.retryAfter },
    }));
}

module.exports = { apiRateLimit, clientKey, LIMIT, EXEMPT };
