'use strict';
/**
 * The refusals that answered in a second shape, and the guard that keeps a third from appearing.
 *
 * WHY THIS FILE EXISTS. The catalogue (backend/lib/failures.js) and its two suites cover every
 * failure the API's own routes raise: tests/failure-shapes.test.js executes one request per code
 * against a real server, and tests/failure-catalogue.test.js keeps the catalogue and the code in
 * step. Neither looks at the surfaces that build their bodies somewhere else, and three of them
 * answered a failure with no `code`, no `fix` and no `source`:
 *
 *   the original modular backend   backend/controllers/*.js through backend/middleware/error.middleware.js
 *   the legacy bridge's body limit backend/routes/legacy.bridge.js, 413 at 16KB
 *   a catalogue sync already running backend/routes/admin.api.routes.js, 409
 *
 * Each is proved here with the request that reaches it, and the last test walks the backend's own
 * source so a fourth one cannot be added quietly.
 *
 * A NOTE ON THE STATUSES. Nothing here changes a status or a sentence: the 409 is still a 409 and
 * the 413 still says "max 16KB", because callers branch on those. What changed is that the body now
 * carries the keys the rest of the API carries.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-envelope-sites-${process.pid}.json`);
delete process.env.RATE_LIMIT_OFF;

/* The administrator guard is stubbed before anything loads the routes, and only for a request that
 * asks for it: the 409 below lives behind requireAuth and requireRole, and reaching it for real
 * needs a database this suite does not have. Every other request still goes to the real guard. */
const auth = require('../../backend/middleware/auth');
const realRequireAuth = auth.requireAuth;
const realRequireRole = auth.requireRole;
const PROBE_HEADER = 'x-probe-admin';
const PROBE_ADMIN = { id: 1, role: 'admin', scopes: ['manage_catalogue'] };
auth.requireAuth = (req, res, next) => {
  if (req.headers[PROBE_HEADER]) { req.user = PROBE_ADMIN; return next(); }
  return realRequireAuth(req, res, next);
};
auth.requireRole = (...roles) => (req, res, next) => {
  if (req.headers[PROBE_HEADER]) { req.user = req.user || PROBE_ADMIN; return next(); }
  return realRequireRole(...roles)(req, res, next);
};

const express = require('express');
const helpers = require('../../backend/middleware/error.middleware');
const { createApp, errorHandler } = require('../../backend/app');
const failures = require('../../backend/lib/failures');

const ROOT = require('../paths').ROOT;
const ENVELOPE_KEYS = ['success', 'status', 'code', 'error', 'message', 'fix', 'source'];

function start(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function close(server) {
  return new Promise((resolve) => server.close(resolve));
}

function request(port, method, pathname, { body, headers } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : Buffer.from(body, 'utf8');
    const req = http.request({
      host: '127.0.0.1', port, method, path: pathname,
      headers: Object.assign(payload ? { 'Content-Type': 'application/json', 'Content-Length': payload.length } : {}, headers || {}),
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let parsed = null;
        try { parsed = text ? JSON.parse(text) : null; } catch (err) { parsed = null; }
        resolve({ status: res.statusCode, headers: res.headers, body: parsed, text });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

/** A response object the legacy helpers can write to, so the body can be read back as a client reads it. */
function recorder() {
  const out = { status: null, headers: null, body: null };
  return {
    out,
    writeHead(status, headers) { out.status = status; out.headers = headers; },
    end(text) { out.body = JSON.parse(text); },
  };
}

function assertEnvelope(body, where) {
  for (const key of ENVELOPE_KEYS) {
    assert.ok(Object.prototype.hasOwnProperty.call(body, key), `${where}: the body has no ${key}`);
  }
  assert.equal(body.success, false, `${where}: success is not false`);
  assert.equal(typeof body.error, 'string', `${where}: error is not a sentence`);
  assert.equal(body.error, body.message, `${where}: error and message disagree`);
  assert.equal(typeof body.fix, 'string', `${where}: there is no fix`);
  assert.match(body.source, /^(?:backend|tests|scripts)\/[^\s:]+$/, `${where}: source is ${body.source}`);
}

/* ------------------------------------------------------------------ the legacy helpers */

test('a legacy refusal keeps its sentence and gains the envelope', () => {
  const res = recorder();
  helpers.sendJSON(res, 400, { error: 'A valid email address is required.' });
  assert.equal(res.out.status, 400);
  assertEnvelope(res.out.body, 'the legacy 400');
  assert.equal(res.out.body.code, 'VALIDATION_FAILED');
  assert.equal(res.out.body.message, 'A valid email address is required.');
});

test('a legacy not-found and a legacy bad request answer their own codes', () => {
  const missing = recorder();
  helpers.handleNotFound(missing, 'Course');
  assert.equal(missing.out.status, 404);
  assertEnvelope(missing.out.body, 'the legacy 404');
  assert.equal(missing.out.body.code, 'NOT_FOUND');
  assert.match(missing.out.body.message, /Course not found/);

  const bad = recorder();
  helpers.handleBadRequest(bad, 'Invalid JSON payload for course verification.');
  assert.equal(bad.out.status, 400);
  assert.equal(bad.out.body.code, 'VALIDATION_FAILED');
  assert.equal(bad.out.body.message, 'Invalid JSON payload for course verification.');
});

test('a legacy failure does not echo the error, and carries the fields it needs to', () => {
  const res = recorder();
  helpers.handleError(res, new Error('SELECT * FROM app_users WHERE email = ?'), 'The catalogue could not be read.');
  assert.equal(res.out.status, 500);
  assertEnvelope(res.out.body, 'the legacy 500');
  assert.equal(res.out.body.code, 'INTERNAL');
  assert.equal(res.out.body.message, 'The catalogue could not be read.');
  assert.doesNotMatch(JSON.stringify(res.out.body), /SELECT|app_users|details/);

  /* A helper body that carried a fact of its own keeps it: the shape adds keys, it does not drop
   * the ones a caller reads. */
  const extra = recorder();
  helpers.sendJSON(extra, 503, { success: false, error: 'A database is required to build a quiz.', verified: false });
  assertEnvelope(extra.out.body, 'the legacy 503');
  assert.equal(extra.out.body.code, 'DB_UNREACHABLE');
  assert.equal(extra.out.body.verified, false);
});

test('a legacy 500 with no sentence uses the catalogue sentence, not the placeholder', () => {
  const res = recorder();
  helpers.handleError(res, new Error('boom'));
  assert.equal(res.out.status, 500);
  assertEnvelope(res.out.body, 'the placeholder 500');
  assert.equal(res.out.body.message, failures.CODES.INTERNAL.message);
});

/* ------------------------------------------------------------------ the two routes */

test('the legacy bridge answers its 16KB limit in the one shape', async () => {
  const app = createApp({ mode: 'lite' });
  const server = await start(app);
  try {
    const port = server.address().port;
    /* A valid JSON body over the bridge's own 16KB limit, on a path no router answers, so the
     * bridge's check is the thing that refuses it. */
    const answer = await request(port, 'POST', '/api/v1/legacy-probe', {
      body: JSON.stringify({ email: 'a@b.co', pad: 'x'.repeat(20 * 1024) }),
    });
    assert.equal(answer.status, 413, answer.text);
    assertEnvelope(answer.body, 'the bridge 413');
    assert.equal(answer.body.code, 'BODY_TOO_LARGE');
    assert.equal(answer.body.message, 'Request body too large (max 16KB)');
    assert.equal(answer.body.source, 'backend/routes/legacy.bridge.js');
  } finally {
    await close(server);
  }
});

test('a catalogue sync already running answers 409 in the one shape, and keeps its runId', async () => {
  const syncState = require('../../backend/sync/state');
  const adminRouter = require('../../backend/routes/admin.api.routes');
  const realIsActive = syncState.isActive;
  const realStatus = syncState.status;
  syncState.isActive = () => true;
  syncState.status = () => ({ runId: 'sync-probe-run' });
  const app = express();
  app.use('/api/v1', adminRouter);
  /* The real handler: the 409 is an ApiError thrown by the route, and what a caller reads is the
   * handler's answer to it. */
  app.use(errorHandler);
  const server = await start(app);
  try {
    const answer = await request(server.address().port, 'POST', '/api/v1/admin/sync', {
      headers: { [PROBE_HEADER]: '1' },
    });
    assert.equal(answer.status, 409, answer.text);
    assertEnvelope(answer.body, 'the sync 409');
    assert.equal(answer.body.code, 'CONFLICT');
    assert.equal(answer.body.status, 409);
    assert.equal(answer.body.runId, 'sync-probe-run');
    assert.match(answer.body.message, /already running/);
  } finally {
    await close(server);
    syncState.isActive = realIsActive;
    syncState.status = realStatus;
  }
});

/* ------------------------------------------------------------------ the guard */

/* Files that answer a failure without the envelope on purpose, and why. */
const ALLOWED = new Map([
  ['backend/routes/health.api.routes.js', 'the health report keeps its own body: `status` there means ok or degraded, which the catalogue documents under DEPENDENCY_DOWN'],
  ['backend/middleware/page-gate.js', 'a refused document answers HTML, not an API body'],
  ['backend/app.js', 'a mistyped page address answers the site\'s own 404 document'],
]);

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

test('no route writes a failure body without the envelope', () => {
  const offenders = [];
  for (const file of sources(path.join(ROOT, 'backend'))) {
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    if (ALLOWED.has(rel)) continue;
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(/res\.status\(\s*([45]\d{2})\s*\)/g)) {
      /* The answer built right after the status is what matters; 400 characters is enough for every
       * chained call in this codebase and short enough not to credit the next route's answer. */
      const after = text.slice(match.index, match.index + 400);
      if (/failures\.envelope\(|\.sendFile\(|\.send\(|\.end\(/.test(after)) continue;
      offenders.push(`${rel}: res.status(${match[1]})`);
    }
  }
  assert.deepEqual(offenders, [], `these failures do not answer with the one envelope: ${offenders.join(', ')}`);
});
