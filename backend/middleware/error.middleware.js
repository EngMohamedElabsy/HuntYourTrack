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

/** The one refusal body for a legacy helper: the caller's sentence under the status's code. */
function refusal(statusCode, data) {
    const given = data && typeof data === 'object' ? data : {};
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
    /* "Internal Server Error" is a placeholder, not a sentence a person can act on. When the caller
     * wrote nothing better, the catalogue's INTERNAL sentence names what happened and where to look,
     * and envelope() supplies it for a body with no sentence. */
    const authored = typeof message === 'string' && message.trim() && message !== 'Internal Server Error'
        ? message
        : null;
    sendJSON(res, 500, authored ? { error: authored } : {});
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
    handleError,
    handleNotFound,
    handleBadRequest,
    refusal
};
