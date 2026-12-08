'use strict';
/**
 * The original modular backend, mounted behind this API.
 *
 * Every path this API answers is served by backend/routes/*.api.routes.js.
 * Anything it does not answer is handed to the modules that shipped with the
 * project — backend/routes/auth.routes.js, courses.routes.js,
 * opportunities.routes.js, cv.routes.js and registry.routes.js — exactly as
 * they were written, so the original endpoints keep working unchanged.
 *
 * Those handlers expect the request body as the raw JSON string, so app.js
 * keeps a copy of it (req.rawBody) while parsing. Their own 16KB body limit and
 * rate limiter are applied here, as they were in the original server.js.
 */
const { checkRateLimit } = require('../middleware/rate-limit.middleware');

const { authRoutes } = require('./auth.routes');
const { coursesRoutes } = require('./courses.routes');
const { opportunitiesRoutes } = require('./opportunities.routes');
const { cvRoutes } = require('./cv.routes');
const { registryRoutes } = require('./registry.routes');

const MAX_BODY_BYTES = 16 * 1024; // the original server's body limit

const ROUTERS = [authRoutes, coursesRoutes, opportunitiesRoutes, cvRoutes, registryRoutes];

function legacyBridge(req, res, next) {
    if (!req.path.startsWith('/api/')) return next();

    const body = typeof req.rawBody === 'string' ? req.rawBody : '';
    if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
        res.status(413).json({
            error: 'Request body too large (max 16KB)',
            message: 'Request body too large (max 16KB)',
        });
        return;
    }

    if (!checkRateLimit(req, res)) return;

    try {
        for (const router of ROUTERS) {
            if (router(req, res, req.path, req.query || {}, body)) return;
        }
    } catch (err) {
        next(err);
        return;
    }

    return next();
}

module.exports = { legacyBridge, ROUTERS };
