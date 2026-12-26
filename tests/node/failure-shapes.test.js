'use strict';
/**
 * Every failure says the same thing in the same way, and each one says something different.
 *
 * WHAT THIS FILE PROVES, AND WHY IT IS A REQUEST RATHER THAN A DESCRIPTION. A catalogue of failures
 * is only worth having if the failures really answer with it, so every entry in
 * tests/support/failure-probes.js is executed here against a real server: the lite-mode Express app
 * (no database, the real routes and the real error handler) for everything a caller can reach, and a
 * route mounting a real module for the failures only a deployment produces - a database that is
 * down, a schema that is behind, another service refusing. Each answer is checked for the status,
 * the code, the four envelope fields, and for the things an answer must never carry: a stack, a line
 * number, an absolute path, a query, or another service's raw error.
 *
 * THE OTHER HALF IS IN tests/failure-catalogue.test.js: the catalogue and the code agree about which
 * codes exist, and no two failures share a sentence.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const express = require('express');

process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-failure-shapes-${process.pid}.json`);
process.env.SEED_DEMO_ADMIN = 'true';
process.env.LITE_ADMIN_PASSWORD = 'HuntYourTrack2026!';
delete process.env.RATE_LIMIT_OFF;

/* THE ADMIN ROUTER'S GUARD IS STUBBED BEFORE THE APP IS LOADED, and only for a request that asks
 * for it. Two of the failures this file proves - a spent allowance and a failing upstream - only
 * happen behind an administrator route, and reaching that route for real needs a database this suite
 * does not have. The stub answers only when a request carries the probe header, and every other
 * request still goes to the real guard, so the 401 and 403 probes below are the real thing. */
const authMiddleware = require('../../backend/middleware/auth');
const realRequireAuth = authMiddleware.requireAuth;
const realRequireRole = authMiddleware.requireRole;
const PROBE_HEADER = 'x-probe-admin';
const probeAdmin = { id: 1, role: 'admin', scopes: ['manage_catalogue'] };
authMiddleware.requireAuth = (req, res, next) => {
  if (req.headers[PROBE_HEADER] === '1') { req.user = probeAdmin; return next(); }
  return realRequireAuth(req, res, next);
};
authMiddleware.requireRole = (...roles) => (req, res, next) => {
  if (req.headers[PROBE_HEADER] === '1') { req.user = req.user || probeAdmin; return next(); }
  return realRequireRole(...roles)(req, res, next);
};

const { createApp, errorHandler } = require('../../backend/app');
const { asyncHandler } = require('../../backend/lib/http');
const failures = require('../../backend/lib/failures');
const PROBES = require('../support/failure-probes');

const ROOT = require('../paths').ROOT;

/* A checkout that names a GitHub repository, so a GitHub read has something to ask about whatever
 * checkout this suite runs in. */
const PROBE_CHECKOUT = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-probe-checkout-'));
fs.writeFileSync(path.join(PROBE_CHECKOUT, 'package.json'), JSON.stringify({
  name: 'probe-checkout',
  repository: { type: 'git', url: 'https://github.com/probe/probe.git' },
}));

/* ------------------------------------------------------------------ the real servers */

let lite;
let liteBase;
const synthetic = [];

function start(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function close(server) {
  return new Promise((resolve) => server.close(resolve));
}

/** A request over node:http, so a probe can stub global fetch without capturing its own call. */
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
        let json = null;
        try { json = JSON.parse(text); } catch (err) { json = null; }
        resolve({ status: res.statusCode, headers: res.headers, text, body: json });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

/** An app that mounts one real module behind one real route, then the real error handler. */
async function mount(build) {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  build(app);
  app.use(errorHandler);
  const server = await start(app);
  synthetic.push(server);
  return server.address().port;
}

/* ------------------------------------------------------------------ the accounts */

const studentEmail = `probe-student-${process.pid}@example.com`;
const conflictEmail = `probe-conflict-${process.pid}@example.com`;
const probeEmail = `probe-login-${process.pid}@example.com`;
let studentToken = null;
let adminToken = null;
let courseId = null;

async function register(email, name) {
  return request(lite.address().port, 'POST', '/api/v1/auth/register', {
    body: JSON.stringify({ name, email, password: 'FailureProbe123!' }),
  });
}

const ctx = {
  probeEmail,
  conflictEmail,
  get courseId() { return courseId; },

  /** Six failed sign-ins for one address: the sixth is refused by the account limiter. */
  async repeatLogin() {
    const email = `probe-rate-${process.pid}@example.com`;
    let answer = null;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      answer = await request(lite.address().port, 'POST', '/api/v1/auth/login', {
        body: JSON.stringify({ email, password: 'not-the-password' }),
      });
      if (answer.status === 429) return answer;
    }
    return answer;
  },

  /** A request against the lite server: the real app, no database. */
  lite(method, pathname, options = {}) {
    const headers = {};
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    if (options.contentType) headers['Content-Type'] = options.contentType;
    const body = options.raw !== undefined ? options.raw : (options.body === undefined ? undefined : JSON.stringify(options.body));
    return request(lite.address().port, method, pathname, { body, headers });
  },

  async student() {
    if (!studentToken) throw new Error('the probe student was not created');
    return studentToken;
  },

  async admin() {
    if (!adminToken) throw new Error('the demo administrator did not sign in');
    return adminToken;
  },

  /** One GitHub read, with GitHub answering `status`. The admin route and the reader are the real ones. */
  async githubReads(status, text) {
    /* The route reads the repository this checkout belongs to, and a checkout with no GitHub remote
     * (a copy, a tarball, a mirror) has nothing to ask about - so the read is pointed at a checkout
     * that names one. Everything else is untouched: the admin route, the reader, its classifier.
     *
     * A token is set for the length of the call, because a refusal from GitHub is only this code
     * when the deployment has a credential to be refused with: with no token the reader answers the
     * state it is in and asks GitHub nothing (see githubReadsUnconfigured below). */
    const github = require('../../backend/lib/pipeline-github');
    const realRuns = github.runs;
    github.runs = (root, limit) => realRuns(PROBE_CHECKOUT, limit);
    const port = await mount((app) => { app.use('/api/v1', require('../../backend/routes/admin.api.routes')); });
    const realFetch = global.fetch;
    global.fetch = async () => ({ ok: false, status, text: async () => text, json: async () => null });
    const saved = process.env.GITHUB_TOKEN;
    process.env.GITHUB_TOKEN = 'probe-token';
    try {
      return await request(port, 'GET', '/api/v1/admin/pipeline/github', { headers: { [PROBE_HEADER]: '1' } });
    } finally {
      global.fetch = realFetch;
      github.runs = realRuns;
      if (saved === undefined) delete process.env.GITHUB_TOKEN;
      else process.env.GITHUB_TOKEN = saved;
    }
  },

  /** The same route on a server with no GitHub token whose anonymous allowance is spent. */
  async githubReadsUnconfigured() {
    const github = require('../../backend/lib/pipeline-github');
    const realRuns = github.runs;
    github.runs = (root, limit) => realRuns(PROBE_CHECKOUT, limit);
    const port = await mount((app) => { app.use('/api/v1', require('../../backend/routes/admin.api.routes')); });
    const realFetch = global.fetch;
    let asked = 0;
    global.fetch = async () => {
      asked += 1;
      return { ok: false, status: 403, text: async () => 'API rate limit exceeded for 203.0.113.9', json: async () => null };
    };
    const saved = { t: process.env.GITHUB_TOKEN, g: process.env.GH_TOKEN, a: process.env.GITHUB_API_TOKEN };
    delete process.env.GITHUB_TOKEN;
    delete process.env.GH_TOKEN;
    delete process.env.GITHUB_API_TOKEN;
    try {
      const answer = await request(port, 'GET', '/api/v1/admin/pipeline/github', { headers: { [PROBE_HEADER]: '1' } });
      /* without a token the route reads GitHub anonymously, as it should: the state it answers is
       * about the credential, not about having refused to ask */
      assert.ok(asked > 0, 'the route read GitHub on the anonymous allowance');
      return answer;
    } finally {
      global.fetch = realFetch;
      github.runs = realRuns;
      if (saved.t === undefined) delete process.env.GITHUB_TOKEN; else process.env.GITHUB_TOKEN = saved.t;
      if (saved.g === undefined) delete process.env.GH_TOKEN; else process.env.GH_TOKEN = saved.g;
      if (saved.a === undefined) delete process.env.GITHUB_API_TOKEN; else process.env.GITHUB_API_TOKEN = saved.a;
    }
  },

  /** A route whose handler throws, so the real error handler answers. */
  async thrown(error) {
    const port = await mount((app) => {
      app.get('/api/v1/probe/throws', asyncHandler(async () => { throw error; }));
    });
    return request(port, 'GET', '/api/v1/probe/throws');
  },

  /** A correctly signed quizId whose sitting window has passed, graded by the real grader. */
  async expiredQuiz() {
    const verification = require('../../backend/lib/completion-verification');
    const secret = 'probe-secret';
    const payload = { c: String(courseId), u: '1', k: { q1: 0 }, e: Date.now() - 60000 };
    const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
    const port = await mount((app) => {
      app.post('/api/v1/completions', asyncHandler(async (req, res) => {
        const verdict = verification.gradeQuiz({
          quizId: `${body}.${sig}`, answers: { q1: 0 }, courseId: String(courseId), userId: '1', secret,
        });
        res.json({ success: verdict.verified });
      }));
    });
    return request(port, 'POST', '/api/v1/completions', { body: JSON.stringify({}) });
  },

  /** The real schema gate in front of a route, with the ledger saying one migration is missing. */
  async schemaBehind() {
    const { createSchemaGate } = require('../../backend/middleware/schema-gate');
    const port = await mount((app) => {
      app.use('/api/v1', createSchemaGate({
        queryAll: async () => [],
        mode: 'full',
        state: async () => ({ ok: false, expected: 12, applied: 11, missing: ['056_employer_memberships.sql'] }),
      }));
      app.get('/api/v1/saves', (req, res) => res.json({ success: true, saves: [] }));
    });
    return request(port, 'GET', '/api/v1/saves');
  },

  /** The real health router, with the two database probes answering down. */
  async healthDown() {
    const mysqlDb = require('../../backend/db/mysql');
    const mongo = require('../../backend/db/mongo');
    const realMysql = mysqlDb.health;
    const realMongo = mongo.health;
    mysqlDb.health = async () => ({ connected: false, engine: 'mysql', error: 'connect ECONNREFUSED 127.0.0.1:3306' });
    mongo.health = async () => ({ connected: true, engine: 'mongodb', latencyMs: 2 });
    const port = await mount((app) => { app.use('/api/v1', require('../../backend/routes/health.api.routes').router); });
    /* The stubs have to be in place while the request runs, not while the server is mounted. They
     * used to be restored on the line before the request, so the router read the real probes - and
     * on a machine with no MySQL that still answered 503, because the real probe was down anyway.
     * In the nightly's full mode, where MySQL is up, the same three probes answered 200 and failed
     * (run 28, 15 December). This was a stub that only worked when something else was already
     * absent. */
    try {
      return await request(port, 'GET', '/api/v1/health');
    } finally {
      mysqlDb.health = realMysql;
      mongo.health = realMongo;
    }
  },
};

/* ------------------------------------------------------------------ setup */

test.before(async () => {
  lite = await start(createApp({ mode: 'lite' }));
  liteBase = `http://127.0.0.1:${lite.address().port}`;
  assert.ok(liteBase);

  const catalogue = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend', 'data', 'courses-catalog.json'), 'utf8'));
  courseId = catalogue[0].id;

  const created = await register(studentEmail, 'Failure Probe Student');
  assert.equal(created.status, 201, `the probe student could not be created: ${created.text}`);
  studentToken = created.body.token;

  /* The conflict probe needs the address to exist first, so it is registered here and the probe
   * registers it again. */
  const conflict = await register(conflictEmail, 'Failure Probe Twice');
  assert.equal(conflict.status, 201, `the conflict address could not be created: ${conflict.text}`);

  const login = await request(lite.address().port, 'POST', '/api/v1/auth/login', {
    body: JSON.stringify({ email: 'youssef.kamal@example.com', password: 'HuntYourTrack2026!' }),
  });
  assert.equal(login.status, 200, `the demo administrator did not sign in: ${login.text}`);
  adminToken = login.body.token;
});

test.after(async () => {
  await close(lite);
  for (const server of synthetic) await close(server);
  try { fs.unlinkSync(process.env.LITE_STATE_FILE); } catch (err) { /* nothing to clean */ }
});

/* ------------------------------------------------------------------ the checks */

const ENVELOPE_KEYS = ['success', 'status', 'code', 'error', 'message', 'fix', 'source'];

/* What an answer must never carry. A stack frame, a line number, the path of the checkout, a query,
 * a driver's own sentence: each of these was in an answer this API used to give. */
const LEAKS = [
  { name: 'a stack frame', test: (body) => /\n\s+at\s/.test(JSON.stringify(body)) },
  { name: 'a line number', test: (body) => /\.js:\d+/.test(JSON.stringify(body)) },
  { name: 'an absolute path', test: (body) => /(?:^|["'\s])\/(?:downloads|home|tmp|usr|var)\//.test(JSON.stringify(body)) },
  { name: 'a query', test: (body) => /\b(?:SELECT|INSERT INTO|UPDATE .* SET|DELETE FROM)\b/.test(JSON.stringify(body)) },
];

/* Filled by the first test, read by the second: a probe runs once, and the two checks look at the
 * same answers rather than making every request twice. */
const ANSWERED = [];

test('every probe answers with its status, its code and the one envelope', async () => {
  const seen = new Set();
  for (const probe of PROBES) {
    const answer = await probe.run(ctx);
    const where = `${probe.status} ${probe.code} (${probe.request})`;
    assert.equal(answer.status, probe.status, `${where}: answered ${answer.status}: ${answer.text}`);
    assert.ok(answer.body, `${where}: the body was not JSON: ${answer.text}`);
    const body = answer.body;
    for (const key of ENVELOPE_KEYS) {
      assert.ok(Object.prototype.hasOwnProperty.call(body, key), `${where}: the body has no ${key}`);
    }
    assert.equal(body.success, false, `${where}: success is not false`);
    /* /health keeps its own `status` (ok or degraded) because the health page and the deployment
     * checks read it; every other failure repeats the HTTP status in the body. */
    const report = body.code === 'DEPENDENCY_DOWN';
    assert.equal(body.status, report ? 'degraded' : probe.status, `${where}: the body's status is ${body.status}`);
    assert.equal(body.code, probe.code, `${where}: the code is ${body.code}: ${answer.text}`);
    assert.equal(typeof body.error, 'string', `${where}: error is not a sentence`);
    assert.equal(body.error, body.message, `${where}: error and message disagree`);
    assert.ok(body.error.trim().length > 20, `${where}: the sentence is too short to say anything`);
    assert.ok(typeof body.fix === 'string' && body.fix.trim().length > 20, `${where}: there is no fix`);
    assert.match(body.source, /^(?:backend|tests|scripts)\/[^\s:]+$/, `${where}: source is ${body.source}`);
    for (const leak of LEAKS) assert.ok(!leak.test(body), `${where}: the body carries ${leak.name}`);
    assert.ok(!seen.has(body.code), `${where}: another probe already answered ${body.code}`);
    seen.add(body.code);
    ANSWERED.push({ probe, body });
  }
  assert.equal(seen.size, PROBES.length);
});

test('the same status can answer more than one code, and each says something different', async () => {
  const byStatus = new Map();
  for (const probe of PROBES) {
    if (!byStatus.has(probe.status)) byStatus.set(probe.status, []);
    byStatus.get(probe.status).push(probe);
  }
  for (const [status, probes] of byStatus) {
    if (probes.length < 2) continue;
    const sentences = probes.map((probe) => {
      const answered = ANSWERED.find((entry) => entry.probe === probe);
      assert.ok(answered, `${probe.code} was not answered by the probe run`);
      return answered.body.message;
    });
    assert.equal(new Set(sentences).size, sentences.length, `two ${status} answers share a sentence`);
  }
});

test('an unexpected error does not hand the caller the error', async () => {
  const answer = await ctx.thrown(new Error('probe: a handler failed'));
  assert.equal(answer.status, 500);
  assert.equal(answer.body.code, 'INTERNAL');
  assert.doesNotMatch(JSON.stringify(answer.body), /a handler failed/);
  assert.doesNotMatch(JSON.stringify(answer.body), /probe: a handler failed/);
});

test('a database that is down does not hand the caller the driver sentence', async () => {
  const answer = await ctx.thrown(Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:3306'), { code: 'ECONNREFUSED' }));
  assert.equal(answer.status, 503);
  assert.equal(answer.body.code, 'DB_UNREACHABLE');
  /* The sentence is the catalogue's, not the driver's; the driver's own code is reported beside it,
   * because that is the fact that identifies the failure for an operator. */
  assert.doesNotMatch(answer.body.message, /ECONNREFUSED/);
  assert.doesNotMatch(answer.body.message, /127\.0\.0\.1/);
  assert.equal(answer.body.driver.code, 'ECONNREFUSED');
});

test('the schema gate names the migration and the command, and nothing about the host', async () => {
  const answer = await ctx.schemaBehind();
  assert.equal(answer.status, 503);
  assert.equal(answer.body.code, 'SCHEMA_BEHIND');
  assert.match(answer.body.message, /056_employer_memberships\.sql/);
  assert.match(answer.body.message, /npm run migrate/);
  assert.deepEqual(answer.body.schema.missing, ['056_employer_memberships.sql']);
  assert.equal(answer.body.hint, 'run npm run migrate');
});

test('a spent allowance and a failing service are told apart', async () => {
  const allowance = await ctx.githubReads(403, 'API rate limit exceeded for 203.0.113.9');
  assert.equal(allowance.status, 402);
  assert.equal(allowance.body.code, 'ALLOWANCE_EXHAUSTED');
  assert.equal(allowance.body.runs.code, 'ALLOWANCE_EXHAUSTED');
  /* The console still gets the object it renders, beside the envelope rather than instead of it. */
  assert.ok(Array.isArray(allowance.body.runs.runs));

  const upstream = await ctx.githubReads(500, 'upstream is unwell');
  assert.equal(upstream.status, 502);
  assert.equal(upstream.body.code, 'UPSTREAM_FAILED');
  assert.notEqual(allowance.body.message, upstream.body.message);
});

test('a server with no GitHub token answers the state it is in, not a payment error', async () => {
  const answer = await ctx.githubReadsUnconfigured();
  /* 402 means the caller must pay. A deployment with no credential owes nothing: it is missing a
   * variable, and the console renders that as a state it can show. */
  assert.equal(answer.status, 200, 'a missing credential is not a refusal');
  assert.equal(answer.body.success, true);
  assert.strictEqual(answer.body.code, undefined, 'no failure code for a credential that was never set');
  assert.strictEqual(answer.body.runs.configured, false);
  assert.match(answer.body.runs.reason, /GITHUB_TOKEN/);
  assert.equal(answer.body.runs.repo, 'probe/probe', 'the card names the repository a token would read');
  assert.deepEqual(answer.body.runs.runs, [], 'no invented run');
});

test('a health answer that is not ok names the dependency and keeps its own shape', async () => {
  const answer = await ctx.healthDown();
  assert.equal(answer.status, 503);
  assert.equal(answer.body.code, 'DEPENDENCY_DOWN');
  assert.equal(answer.body.status, 'degraded');
  assert.match(answer.body.problem, /MySQL is not reachable/);
});

test('the rate limiter says how long to wait, in the body and in the header', async () => {
  const answer = await ctx.repeatLogin();
  assert.equal(answer.status, 429);
  assert.equal(answer.body.code, 'RATE_LIMITED');
  assert.ok(answer.body.retryAfter >= 1);
  assert.equal(answer.headers['retry-after'], String(answer.body.retryAfter));
});

test('a failure names a module a reader can open, never a line', () => {
  for (const code of failures.codes()) {
    const entry = failures.entryOf(code);
    assert.doesNotMatch(entry.raisedBy, /\.js:\d+/, `${code}: raisedBy carries a line number`);
    assert.doesNotMatch(entry.fix, /\.js:\d+/, `${code}: fix carries a line number`);
    assert.doesNotMatch(entry.cause, /\.js:\d+/, `${code}: cause carries a line number`);
  }
});

/* The probe list is also what docs/reference/failures.md prints, so a status the documentation
 * claims is reachable has to be reachable here. */
test('the probe list covers every status the catalogue uses', () => {
  const probed = new Set(PROBES.map((probe) => probe.status));
  const catalogued = new Set(failures.codes().map((code) => failures.entryOf(code).status));
  for (const status of catalogued) {
    assert.ok(probed.has(status), `no probe produces a ${status}`);
  }
});
