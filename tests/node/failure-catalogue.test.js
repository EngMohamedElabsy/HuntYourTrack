'use strict';
/**
 * The catalogue and the code agree, and no two failures say the same thing.
 *
 * THE TWO DIRECTIONS THE USER ASKED FOR. Every code a route raises must be in
 * backend/lib/failures.js, and every code in the catalogue must be raised somewhere. A failure in
 * the code but not in the file fails this suite, and so does the reverse. The check is static (it
 * reads the backend's own source) so it cannot be satisfied by a route that forgot to be covered.
 *
 * WHAT COUNTS AS "RAISED". Three ways a code reaches a client, and all three are checked:
 *
 *   named at a raise site        `new ApiError(403, '…', { code: 'FORBIDDEN_ROLE' })`, `fail('X')`
 *   chosen by the status         `new ApiError(404, '…')` answers NOT_FOUND (failures.BY_STATUS)
 *   chosen by a classifier       a refusal from another service (failures.UPSTREAM_CODES), and the
 *                                reason a session died (failures.SESSION_REASONS)
 *
 * The third kind is a list in the catalogue rather than a literal at a call site, which is why it is
 * named there: the classification is one rule, and this test can see every code the rule can pick.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const failures = require('../../backend/lib/failures');
const { ApiError, fail } = require('../../backend/lib/http');
const { render, OUT } = require('../../scripts/ci/render-failures-doc');

const ROOT = require('../paths').ROOT;
const BACKEND = path.join(ROOT, 'backend');

/* Every .js file this repository writes under backend/, and nothing else. node_modules and .git are
 * skipped by name: a dependency's own error codes are not refusals this API can produce, and the
 * walk used to pass here only because node_modules happened to be a symlink, which readdir reports
 * as neither a directory nor a file - so the check passed on a developer machine and failed in CI,
 * where `npm ci --prefix backend` leaves a real directory behind. */
const SKIP = new Set(['node_modules', '.git']);

function sources(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sources(full));
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

const FILES = sources(BACKEND);

/* Codes that live on an internal Error and never reach a client, so they are not failures in this
 * catalogue's sense. `BAD_INPUT` is raised by backend/lib/data-inputs.js while it reads a shipped
 * file, and `ETIMEOUT` by backend/mode.js when a probe does not answer; both are caught by the code
 * that raised them, and neither is ever an HTTP answer. The list is checked against the source, so a
 * name in it that no longer exists fails this suite rather than hiding a new one. */
/* TIMEOUT is the link-preview module's own reason code, not a failure: GET /link-preview answers
 * 200 with { card: null, reason: 'TIMEOUT' } when the site did not answer in time, because a link the
 * server could not read is not something the reader has to act on - the message shows the site and
 * the path instead. A code that never becomes an HTTP failure has no status and no copy to give it. */
const INTERNAL_CODES = new Set(['BAD_INPUT', 'ETIMEOUT', 'TIMEOUT']);

/* EVERY FORM A CODE CAN BE NAMED IN, and nothing else.
 *
 * This list is the scanner's whole field of view, so a form missing from it is a form the check
 * cannot see - and a code named only through the missing form looks unreachable while the status
 * default quietly covers for it. That is exactly what happened to MODE_UNSUPPORTED: the lite router
 * names it through refuse(), the scanner knew three other forms, and the suite passed.
 *
 * So the list is data, it is asserted against a worked example per form (a broken pattern fails
 * here rather than silently matching nothing), and every failure message prints it. Adding a helper
 * that takes a code means adding it here; the next person can read what this check cannot see. */
const RAISE_FORMS = [
  { form: "new ApiError(status, '...', { code: 'CODE' })", pattern: /code\s*:\s*'([A-Z][A-Z0-9_]{3,})'/g, example: "new ApiError(403, 'No.', { code: 'FORBIDDEN_ROLE' })" },
  { form: "code = 'CODE'", pattern: /code\s*=\s*'([A-Z][A-Z0-9_]{3,})'/g, example: "this.code = 'NO_ROUTE'" },
  { form: "fail('CODE')", pattern: /fail\(\s*'([A-Z][A-Z0-9_]{3,})'/g, example: "next(fail('AUTH_REQUIRED'))" },
  { form: "refuse(res, status, 'CODE', ...)", pattern: /refuse\(\s*res\s*,\s*\d{3}\s*,\s*'([A-Z][A-Z0-9_]{3,})'/g, example: "refuse(res, 501, 'MODE_UNSUPPORTED', '...')" },
];

/* The forms that produce a STATUS, which is how a code declared reachable-by-status is reached. */
const STATUS_FORMS = [
  /new ApiError\(\s*(\d{3})/g,
  /refuse\(\s*res\s*,\s*(\d{3})/g,
  /sendJSON\(\s*res\s*,\s*(\d{3})/g,
];

const KNOWN_FORMS = RAISE_FORMS.map((entry) => entry.form).join('; ');

/** Every code a route names outright, with the file that names it. */
function namedCodes() {
  const found = new Map();
  for (const file of FILES) {
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    const text = fs.readFileSync(file, 'utf8');
    for (const { pattern } of RAISE_FORMS) {
      for (const match of text.matchAll(pattern)) {
        if (!found.has(match[1])) found.set(match[1], []);
        if (!found.get(match[1]).includes(rel)) found.get(match[1]).push(rel);
      }
    }
  }
  return found;
}

/** Every status some raise site actually produces. */
function producedStatuses() {
  const found = new Set();
  for (const file of FILES) {
    const text = fs.readFileSync(file, 'utf8');
    for (const pattern of STATUS_FORMS) {
      for (const match of text.matchAll(pattern)) found.add(Number(match[1]));
    }
  }
  return found;
}

test('every code a route names is in the catalogue', () => {
  const named = namedCodes();
  const unknown = [...named.keys()].filter((code) => !failures.isCode(code) && !INTERNAL_CODES.has(code));
  assert.deepEqual(unknown, [],
    `these codes are raised in backend/ and not in backend/lib/failures.js: ${unknown.join(', ')}`);
  for (const code of INTERNAL_CODES) {
    assert.ok(named.has(code), `${code} is listed as an internal code and nothing raises it any more`);
  }
});

test('the scanner knows every raise form, and says which ones', () => {
  for (const { form, pattern, example } of RAISE_FORMS) {
    const matched = [...example.matchAll(new RegExp(pattern.source, pattern.flags))].map((m) => m[1]);
    assert.equal(matched.length, 1, `the scanner's pattern for ${form} does not read its own example`);
    assert.match(matched[0], /^[A-Z][A-Z0-9_]{3,}$/, `the scanner's pattern for ${form} captured no code`);
  }
  assert.ok(RAISE_FORMS.length >= 4, 'the scanner knows fewer raise forms than the codebase uses');
});

test('every code in the catalogue is reachable, by name or by a declared route', () => {
  const namedByFile = namedCodes();
  const named = new Set(namedByFile.keys());
  const classified = new Set([
    ...Object.values(failures.UPSTREAM_CODES),
    ...Object.values(failures.SESSION_REASONS),
  ]);
  const declared = failures.REACHED_BY_STATUS;
  const produced = producedStatuses();

  const never = failures.codes().filter((code) => !named.has(code) && !classified.has(code) && !declared.has(code));
  assert.deepEqual(never, [],
    `these codes are catalogued and nothing reaches them by name, by a classifier or by a declared status. `
    + `The scanner knows these raise forms: ${KNOWN_FORMS}. If one of them is missing, add it there.`);

  for (const code of declared) {
    assert.ok(failures.isCode(code), `${code} is declared reachable by status and is not a code`);
    const status = failures.entryOf(code).status;
    assert.equal(failures.BY_STATUS[status], code,
      `${code} is declared reachable by status ${status}, and ${status} answers ${failures.BY_STATUS[status]}`);
    assert.ok(produced.has(status),
      `nothing in backend/ produces a ${status}, so ${code} cannot be reached by its status`);
    assert.ok(!named.has(code),
      `${code} has a named raise site (${(namedByFile.get(code) || []).join(', ')}), so it must not be declared reachable-by-status`);
  }
});

test('every status the catalogue answers has a code that answers it by default', () => {
  const defaults = new Set(Object.values(failures.BY_STATUS));
  for (const code of failures.codes()) {
    const status = failures.entryOf(code).status;
    assert.ok(defaults.has(failures.codeForStatus(status)),
      `${status} has no default code`);
    assert.equal(failures.entryOf(failures.codeForStatus(status)).status, status,
      `the default code for ${status} answers a different status`);
  }
});

test('the whole error family is covered', () => {
  const statuses = new Set(failures.codes().map((code) => failures.entryOf(code).status));
  for (const status of [400, 401, 402, 403, 404, 409, 410, 413, 415, 422, 429, 500, 501, 502, 503]) {
    assert.ok(statuses.has(status), `no code answers ${status}`);
  }
});

test('no two failures share a sentence, or a title, or a fix', () => {
  const codes = failures.codes();
  const messages = new Map();
  const titles = new Map();
  const fixes = new Map();
  for (const code of codes) {
    const entry = failures.entryOf(code);
    for (const [seen, value, what] of [[messages, entry.message, 'sentence'], [titles, entry.title, 'title'], [fixes, entry.fix, 'fix']]) {
      assert.ok(typeof value === 'string' && value.trim().length > 10, `${code}: the ${what} is empty`);
      assert.ok(!seen.has(value), `${code} and ${seen.get(value)} share a ${what}: "${value}"`);
      seen.set(value, code);
    }
  }
});

test('every code says what it means, what causes it, where it is raised and how to fix it', () => {
  for (const code of failures.codes()) {
    const entry = failures.entryOf(code);
    for (const field of ['title', 'means', 'cause', 'raisedBy', 'fix', 'message']) {
      assert.equal(typeof entry[field], 'string', `${code}: ${field} is not a sentence`);
      assert.ok(entry[field].trim().length > 10, `${code}: ${field} says nothing`);
    }
    assert.equal(typeof entry.status, 'number', `${code}: status is not a number`);
    assert.ok(entry.status >= 400 && entry.status <= 599, `${code}: ${entry.status} is not a failure status`);
    /* A line number is wrong the week after it is written, and this file is the one place a person
     * is sent to, so it may not carry one. */
    const whole = [entry.means, entry.cause, entry.raisedBy, entry.fix, entry.message].join(' ');
    assert.doesNotMatch(whole, /\.js:\d+/, `${code}: names a line number`);
  }
});

test('every code answers with the same envelope keys', () => {
  const expected = ['success', 'status', 'code', 'error', 'message', 'fix', 'source'];
  for (const code of failures.codes()) {
    const body = failures.envelope({ code, path: '/api/v1/probe' });
    assert.deepEqual(Object.keys(body).slice(0, expected.length), expected, `${code}: the envelope keys differ`);
    assert.equal(body.success, false, `${code}: success is not false`);
    assert.equal(body.status, failures.entryOf(code).status, `${code}: the body answers a different status`);
    assert.equal(body.code, code, `${code}: the body answers a different code`);
    assert.equal(body.error, body.message, `${code}: error and message disagree`);
    assert.equal(body.path, '/api/v1/probe', `${code}: the path is not carried`);
  }
});

test('a route cannot smuggle a field over the envelope', () => {
  const body = failures.envelope({
    code: 'FORBIDDEN_ROLE',
    path: '/api/v1/x',
    extra: { code: 'INTERNAL', status: 200, message: 'something else', field: 'role', retryAfter: 5 },
  });
  assert.equal(body.code, 'FORBIDDEN_ROLE');
  assert.equal(body.status, 403);
  assert.notEqual(body.message, 'something else');
  assert.equal(body.field, 'role');
  assert.equal(body.retryAfter, 5);
});

test('ApiError takes the code from the status, and keeps one it is given', () => {
  const derived = new ApiError(404, 'No such course.');
  assert.equal(derived.code, 'NOT_FOUND');
  assert.equal(derived.status, 404);
  assert.match(derived.source, /^tests\/[^\s:]+\.js$/);

  const named = new ApiError(401, 'That session has expired.', { code: 'AUTH_SESSION_EXPIRED' });
  assert.equal(named.code, 'AUTH_SESSION_EXPIRED');
  assert.equal(named.toBody('/api/v1/saves').status, 401);

  /* A code that is not in the catalogue is not a code: the status decides, so a typo cannot reach a
   * client as an unlabelled failure. */
  const typo = new ApiError(403, 'Nope.', { code: 'NOT_A_REAL_CODE' });
  assert.equal(typo.code, 'FORBIDDEN');

  const raised = fail('RATE_LIMITED', 'Too many attempts. Wait 10 seconds.');
  assert.equal(raised.status, 429);
  assert.equal(raised.code, 'RATE_LIMITED');
  assert.throws(() => fail('NOT_A_REAL_CODE'), /is not a code/);
});

test('the catalogue document is exactly what the catalogue renders', () => {
  const rendered = render();
  assert.ok(fs.existsSync(OUT), 'docs/reference/failures.md is missing: run node scripts/ci/render-failures-doc.js');
  const current = fs.readFileSync(OUT, 'utf8');
  assert.equal(current, rendered,
    'docs/reference/failures.md is not what backend/lib/failures.js renders: run node scripts/ci/render-failures-doc.js');
});

test('the document names every code, and only codes that exist', () => {
  const doc = fs.readFileSync(OUT, 'utf8');
  const headings = [...doc.matchAll(/^### `([A-Z][A-Z0-9_]+)` — (\d{3})$/gm)].map((m) => ({ code: m[1], status: Number(m[2]) }));
  assert.equal(headings.length, failures.codes().length, 'the document does not have one section per code');
  for (const heading of headings) {
    assert.ok(failures.isCode(heading.code), `${heading.code} is in the document and not in the catalogue`);
    assert.equal(heading.status, failures.entryOf(heading.code).status, `${heading.code}: the document prints a different status`);
  }
  assert.doesNotMatch(doc, /\.js:\d+/, 'the document names a line number');
});
