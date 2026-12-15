'use strict';
const failures = require('./failures');

/* The module a refusal came from, repo-relative and without a line number.
 *
 * WHY THE STACK, AND WHY NOT A LINE NUMBER. Every route in this server raises its refusals with
 * `new ApiError(status, sentence)`, five hundred times over; asking each of them to name its own
 * file would be five hundred chances to name the wrong one, and the name would still be right only
 * until somebody moved the code. The stack already knows the answer, so it is read once at the
 * moment the error is built: the first frame that is not this file and not the catalogue is the
 * module that refused. The line and column are dropped on purpose - a line number in an API answer
 * is wrong the week after it is written, and this product has spent a release cleaning up exactly
 * that kind of drift.
 *
 * The path is kept relative to the repository ("backend/routes/social.api.routes.js"), never the
 * absolute path of the checkout, so an answer never says where the code is installed on the host.
 */
function callerModule() {
  const stack = String((new Error()).stack || '').split('\n');
  for (const line of stack) {
    const match = /((?:backend|tests|scripts)\/[^():\\]+\.js)/.exec(line);
    if (!match) continue;
    if (/^backend\/lib\/(http|failures)\.js$/.test(match[1])) continue;
    return match[1];
  }
  return 'backend/lib/http.js';
}

/**
 * A refusal a route can throw. The handler in backend/app.js turns it into the one refusal body
 * (backend/lib/failures.js), so a route decides what is wrong and the envelope decides how it is
 * written.
 *
 * `extra.code` names the specific failure (AUTH_SESSION_EXPIRED and not just AUTH_REQUIRED); without
 * one the code follows the status, which is still a code a client can branch on and a sentence a
 * person can read.
 */
class ApiError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.name = 'ApiError';
    const asked = Number(status);
    this.status = Number.isFinite(asked) && asked >= 100 && asked <= 599 ? asked : 500;
    this.extra = extra && typeof extra === 'object' ? extra : {};
    this.code = failures.isCode(this.extra.code) ? this.extra.code : failures.codeForStatus(this.status);
    this.source = callerModule();
  }

  /** The body this error answers with, for a caller that holds the request path. */
  toBody(path) {
    return failures.envelope({
      code: this.code,
      message: this.message,
      source: this.source,
      path,
      extra: this.extra,
    });
  }
}

/**
 * Raise the named failure from the catalogue.
 *
 * The status comes from the catalogue, so a code and its status cannot disagree, and the sentence
 * is the one the site wrote (or the catalogue's when it wrote none). A code that is not in the
 * catalogue is a programming error and throws here rather than reaching a client as an unlabelled
 * 500.
 */
function fail(code, message, extra = {}) {
  const entry = failures.entryOf(code);
  if (!entry) throw new Error(`lib/http.js: "${code}" is not a code in backend/lib/failures.js`);
  return new ApiError(entry.status, message || entry.message, { ...extra, code });
}

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

function pagination(query) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const rawLimit = Number.parseInt(query.limit, 10) || 20;
  const limit = Math.min(200, Math.max(1, rawLimit));
  return { page, limit, offset: (page - 1) * limit };
}

function paged(items, total, page, limit, key) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    success: true,
    page,
    limit,
    total: Number(total),
    totalPages,
    count: items.length,
    [key]: items,
  };
}

function likeTerm(q) {
  return `%${String(q).replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
}

module.exports = { ApiError, fail, asyncHandler, pagination, paged, likeTerm, callerModule };
