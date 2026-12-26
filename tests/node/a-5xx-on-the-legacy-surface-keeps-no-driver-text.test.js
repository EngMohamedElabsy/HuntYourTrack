'use strict';
/**
 * A legacy route's 5xx carries a sentence the route wrote, and a 4xx carries the one the module wrote.
 *
 * WHY THIS EXISTS, AND WHY IT TESTS THE CALL SITE. The controllers behind backend/routes/legacy.bridge.js
 * catch an error and answer it. Two of those catches passed the error's own message as the sentence,
 * so an error that was not a refusal - a TypeError, a driver's text, a path - reached a client as a
 * 400 with its own words. The fix is at the call site, not in refusal(): refusal() is the shape every
 * legacy answer goes through, including the 5xx answers whose sentence the route authored and a
 * reader needs ("The catalogue could not be read."). A helper that dropped every 5xx sentence would
 * take that away and leave the leak open through the door it actually used.
 *
 * So handleFailure is what these tests aim at. It keeps a 4xx sentence, because the module that
 * refused wrote it for the person; it replaces anything else with the route's sentence and logs the
 * error. The last test holds the other half: a 5xx that carries an authored sentence still carries it,
 * so the rule cannot drift into "say nothing on a 5xx".
 */
const test = require('node:test');
const assert = require('node:assert');

const { sendJSON, handleFailure, refusal } = require('../../backend/middleware/error.middleware');
const { ApiError } = require('../../backend/lib/http');
const failures = require('../../backend/lib/failures');

const DRIVER_TEXT = "ER_PARSE_ERROR: You have an error in your SQL syntax near 'SELECT * FROM app_users WHERE id = ?' at line 1";

/** The smallest thing sendJSON will write to, so the bytes it produces can be read. */
function capture() {
  const out = { status: 0, body: '' };
  out.writeHead = (status) => { out.status = status; };
  out.end = (chunk) => { out.body = String(chunk); };
  return out;
}

test('a refusal the module authored keeps its sentence', () => {
  const res = capture();
  handleFailure(res, new ApiError(400, 'verificationType must be one of: certificate_url, github_project, quiz.'),
    'The verification type could not be read.');
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.code, 'VALIDATION_FAILED');
  assert.match(body.message, /verificationType must be one of/);
});

test('an error that is not a refusal answers 500 with the route sentence and no error text', () => {
  const res = capture();
  handleFailure(res, new Error(DRIVER_TEXT), 'The verification could not be read. Try again.', { verified: false });
  assert.equal(res.status, 500);
  const body = JSON.parse(res.body);
  assert.equal(body.code, 'INTERNAL');
  assert.equal(body.message, 'The verification could not be read. Try again.');
  assert.equal(body.verified, false);
  assert.doesNotMatch(res.body, /ER_PARSE_ERROR|SELECT \* FROM|app_users|at line 1/);
  assert.ok(body.fix && body.source, 'the answer still says where to look and what to do');
});

test('a 5xx that carries an authored sentence keeps it', () => {
  const res = capture();
  sendJSON(res, 500, { error: 'The catalogue could not be read. Try again.' });
  assert.equal(res.status, 500);
  const body = JSON.parse(res.body);
  assert.equal(body.code, 'INTERNAL');
  assert.equal(body.message, 'The catalogue could not be read. Try again.');
});

test('refusal() keeps a caller sentence on a 4xx', () => {
  const body = refusal(400, { error: 'The email address is not an address.' });
  assert.equal(body.status, 400);
  assert.equal(body.code, 'VALIDATION_FAILED');
  assert.equal(body.message, 'The email address is not an address.');
});

test('the catalogue still supplies a sentence when the caller wrote none', () => {
  const res = capture();
  sendJSON(res, 500, {});
  const body = JSON.parse(res.body);
  assert.equal(body.code, 'INTERNAL');
  assert.equal(body.message, failures.CODES.INTERNAL.message);
});
