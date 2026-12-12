'use strict';
/**
 * A body's keys, checked against the ones a route reads.
 *
 * Every route in this codebase used to read `req.body` key by key and drop the rest without a
 * word. That is fine for a key nobody meant, and it is how a caller learns nothing from a request
 * that half-worked: a CV built from `completed` instead of `completedCourses` came back 200 with
 * no verified courses in it, and a message sent with `participant_email` became a conversation
 * with the platform. The two that cost a person something (backend/lib/postings.js for a posting,
 * backend/lib/message-body.js for a message) already refuse by name; this is the same rule as one
 * reusable function, for the routes that follow.
 *
 * A refusal names every key it does not read and lists the ones it does, so the caller can fix the
 * call from the error alone.
 */

function refuse(what, unknown, allowed) {
  const named = unknown.map((key) => `"${key}"`).join(', ');
  const err = new Error(
    `${what}: ${unknown.length === 1 ? 'field' : 'fields'} ${named} ${unknown.length === 1 ? 'is' : 'are'} not a field this route reads. `
    + `It reads ${allowed.join(', ')}.`
  );
  err.status = 400;
  return err;
}

function objectOf(body) {
  if (body === undefined || body === null) return {};
  if (typeof body !== 'object' || Array.isArray(body)) {
    const err = new Error('A request body must be a JSON object.');
    err.status = 400;
    throw err;
  }
  return body;
}

/** Throws a 400 naming any key in `body` that is not in `allowed`; returns the body. */
function refuseUnknown(what, body, allowed) {
  const clean = objectOf(body);
  const unknown = Object.keys(clean).filter((key) => !allowed.includes(key));
  if (unknown.length) throw refuse(what, unknown, allowed);
  return clean;
}

module.exports = { refuseUnknown, objectOf };
