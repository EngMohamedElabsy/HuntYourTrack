/**
 * HuntYourTrack - Rate Limiting Middleware
 * In-memory sliding window rate limiter (zero dependencies)
 */

const failures = require('../lib/failures');

const requestsPerIp = new Map();
const WINDOW_MS = 60 * 1000; // 1 minute
const MAX_REQUESTS = 120; // 120 requests per minute

function checkRateLimit(req, res) {
    const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1';
    const now = Date.now();

    const record = requestsPerIp.get(ip) || { count: 0, resetTime: now + WINDOW_MS };

    if (now > record.resetTime) {
        record.count = 1;
        record.resetTime = now + WINDOW_MS;
    } else {
        record.count++;
    }

    requestsPerIp.set(ip, record);

    if (record.count > MAX_REQUESTS) {
        const retryAfter = Math.ceil((record.resetTime - now) / 1000);
        /* The same refusal shape as every other layer (backend/lib/failures.js), written with
           writeHead because this middleware answers before Express has a router to json() through.
           retryAfterSeconds stays for the caller that already read it; retryAfter is the name the
           rest of the API uses. */
        res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': String(retryAfter) });
        res.end(JSON.stringify(failures.envelope({
            code: 'RATE_LIMITED',
            message: 'Too many requests. Wait ' + retryAfter + ' seconds, then try again.',
            source: 'backend/middleware/rate-limit.middleware.js',
            path: req.originalUrl || req.url,
            extra: { retryAfter, retryAfterSeconds: retryAfter },
        })));
        return false; // blocked
    }

    return true; // allowed
}

module.exports = { checkRateLimit };
