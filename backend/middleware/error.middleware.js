'use strict';
/**
 * HuntYourTrack - the failure answers of the modules that shipped with the project.
 *
 * WHAT THIS FILE IS. backend/controllers/*.js and the five routers in backend/routes/*.routes.js are
 * the original modular backend, mounted behind this API by backend/routes/legacy.bridge.js. They
 * answer through these helpers, and the helpers used to write `{ success: false, error, details }`:
 * a second shape, on a surface a caller can still reach, that carried no `code`, no `fix` and no
 * `source`. A client reading the failure contract (docs/reference/failures.md) had to know which
 * half of the server answered before it could parse the body.
 *
 * They now build the body with failures.envelope(), the same function backend/app.js's error
 * handler uses, so a refusal from the old surface carries the same keys, the code its status maps to
 * (failures.BY_STATUS), and the fix that belongs to it. Nothing about the status or the sentence
 * changes: these modules write a sentence a person can act on and envelope() keeps it.
 *
 * WHAT THEY NO LONGER WRITE. `details` was a development-mode echo of the error's own message, and a
 * driver error's message can carry the SQL that failed or a filesystem path. The error goes to the
 * log, where the stack belongs, and the answer carries the catalogue's sentence instead.
 *
 * The fourth argument callers pass (a header map) was never applied by this helper and still is not:
 * this change is about the body, and quietly starting to set Cache-Control on answers that did not
 * have it is a different change.
 */
const failures = require('../lib/failures');

const { isUnreachable } = require('../lib/driver-codes');
const { downPage } = require('../lib/down-page');

/** The one refusal body for a legacy helper: the caller's sentence under the status's code. */
function refusal(statusCode, data) {
    const given = data && typeof data === 'object' ? data : {};
    /* A caller that already built the catalogue's envelope hands it here complete, and handleError's
       DB_UNREACHABLE path below does exactly that: success, status, code, error, message, fix,
       source, path. Rebuilding it would wrap a refusal in a second refusal - the code, the fix and
       the source would be dropped and the body would answer with the status's generic sentence
       instead of the database's own. A complete envelope passes through unchanged. */
    if (given.success === false && failures.isCode(given.code) && given.fix && given.source
        && typeof given.message === 'string') {
        return given;
    }
    const sentence = [given.message, given.error].find((value) => typeof value === 'string' && value.trim());
    const extra = {};
    for (const [key, value] of Object.entries(given)) {
        if (failures.RESERVED_KEYS.includes(key) || value === undefined) continue;
        extra[key] = value;
    }
    return failures.envelope({ status: statusCode, message: sentence, extra });
}

function sendJSON(res, statusCode, data, headers) { // eslint-disable-line no-unused-vars
    const asked = Number(statusCode);
    const body = Number.isFinite(asked) && asked >= 400 ? refusal(asked, data) : data;

    res.writeHead(statusCode, {
        'Content-Type': 'application/json'
    });
    res.end(JSON.stringify(body));
}

function handleError(res, err, message = 'Internal Server Error') {
    console.error('[API Error]:', err);
    /* A database that did not answer is not this route's failure and is not a 500: the process is
     * up, the request could not be answered, and the reader can start the database and try again.
     * It answers in the catalogue's shape - code, message, fix, source, path - the same one the
     * server's own error handler produces, so a stopped MongoDB and a stopped MySQL read alike
     * instead of one naming itself and the other saying "Failed to fetch opportunities". The body
     * is complete when it reaches sendJSON, and refusal() passes a complete envelope through
     * unchanged, so the answer is this one refusal and not a refusal wrapped in another. */
    if (isUnreachable(err)) {
        const entry = failures.CODES.DB_UNREACHABLE;
        /* A PAGE IS NOT AN API CALL. A signed-in reader who reloads a page while the database is
           down used to get this envelope as raw JSON on the screen - the same wall of text an API
           client parses - while the same page without a session answered with a page. The person
           who was signed in was the one who got the text. A page request now gets a page: the
           catalogue's own sentence, its code and its fix, with a button that tries again, and the
           JSON stays for the paths a program reads. */
        const req = res.req;
        const path = req && req.url ? String(req.url).split('?')[0] : '';
        const wantsPage = req && typeof req.accepts === 'function' && req.accepts('html')
            && !/^\/api(\/|$)/.test(path) && !/^\/health(\/|$)/.test(path);
        if (wantsPage) {
            const body = downPage(Object.assign({ code: 'DB_UNREACHABLE' }, entry), path, { showFix: String(process.env.NODE_ENV || '').toLowerCase() !== 'production' });
            res.statusCode = entry.status || 503;
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('Retry-After', '30');
            return res.end(body);
        }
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
    /* "Internal Server Error" is a placeholder, not a sentence a person can act on. When the caller
     * wrote nothing better, the catalogue's INTERNAL sentence names what happened and where to look,
     * and envelope() supplies it for a body with no sentence. */
    const authored = typeof message === 'string' && message.trim() && message !== 'Internal Server Error'
        ? message
        : null;
    sendJSON(res, 500, authored ? { error: authored } : {});

}

/**
 * A legacy route answering an error it caught, with the sentence that route wrote.
 *
 * THE CALL SITE DECIDES THE SENTENCE, because the call site is the only thing that knows what it was
 * doing. A refusal the module authored - an ApiError carrying a 4xx status - keeps its own sentence:
 * that sentence names the field, the limit or the format, and it is what the caller acts on. Anything
 * else reaching a route's catch is a bug in this server, and its message can be a TypeError, a
 * driver's text or a path, so it goes to the log and the answer carries the sentence the route wrote.
 *
 * WHY HERE AND NOT IN refusal(). refusal() is the shape every legacy answer goes through, including
 * the ones whose sentence the route wrote for a 5xx - "The catalogue could not be read." is authored
 * and useful, and a helper that dropped every 5xx sentence would take it away while the leak it was
 * meant to stop comes through the call sites that pass an error's own message. The rule belongs where
 * the choice is made.
 */
function handleFailure(res, err, sentence, extra = {}) {
    const asked = Number(err && err.status);
    const authored = Number.isFinite(asked) && asked >= 400 && asked < 500
        && typeof err.message === 'string' && err.message.trim();
    if (authored) {
        return sendJSON(res, asked, { ...extra, error: err.message, message: err.message });
    }
    console.error('[API Error]:', err);
    return sendJSON(res, 500, { ...extra, error: sentence, message: sentence });
}

function handleNotFound(res, resource = 'Endpoint') {
    sendJSON(res, 404, {
        error: `${resource} not found`
    });
}

function handleBadRequest(res, error = 'Invalid request parameters') {
    sendJSON(res, 400, {
        error
    });
}

module.exports = {
    sendJSON,
    handleFailure,
    handleError,
    handleNotFound,
    handleBadRequest,
    refusal
};
