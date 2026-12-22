/**
 * HuntYourTrack - Centralized Error Handler Middleware
 */

const failures = require('../lib/failures');
const { isUnreachable } = require('../lib/driver-codes');

function sendJSON(res, statusCode, data) {
    res.writeHead(statusCode, {
        'Content-Type': 'application/json'
    });
    res.end(JSON.stringify(data));
}

function handleError(res, err, message = 'Internal Server Error') {
    console.error('[API Error]:', err);
    /* A database that did not answer is not this route's failure and is not a 500: the process is
     * up, the request could not be answered, and the reader can start the database and try again.
     * It answers in the catalogue's shape - code, message, fix, source, path - the same one the
     * server's own error handler produces, so a stopped MongoDB and a stopped MySQL read alike
     * instead of one naming itself and the other saying "Failed to fetch opportunities". */
    if (isUnreachable(err)) {
        const entry = failures.CODES.DB_UNREACHABLE;
        return sendJSON(res, entry.status || 503, {
            success: false,
            status: entry.status || 503,
            code: 'DB_UNREACHABLE',
            error: entry.message,
            message: entry.message,
            fix: entry.fix,
            source: 'backend/middleware/error.middleware.js',
            path: res.req && res.req.url ? String(res.req.url).split('?')[0] : undefined,
        });
    }
    sendJSON(res, 500, {
        success: false,
        error: message,
        details: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
}

function handleNotFound(res, resource = 'Endpoint') {
    sendJSON(res, 404, {
        success: false,
        error: `${resource} not found`
    });
}

function handleBadRequest(res, error = 'Invalid request parameters') {
    sendJSON(res, 400, {
        success: false,
        error
    });
}

module.exports = {
    sendJSON,
    handleError,
    handleNotFound,
    handleBadRequest
};
