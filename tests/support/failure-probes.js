'use strict';
/**
 * One request per status, and the failure each must produce.
 *
 * WHY A LIST AND NOT PROSE. The catalogue (backend/lib/failures.js) says what every failure means;
 * this list says which request produces each one, and tests/failure-shapes.test.js executes every
 * entry against a real server and asserts the status, the code and the envelope. So a status the
 * documentation claims is reachable is a status a test actually reached, and
 * scripts/ci/render-failures-doc.js prints the same list into docs/reference/failures.md. Adding a
 * status to the docs without adding a probe here fails the suite.
 *
 * `run(ctx)` gets the helpers the test file builds: the lite-mode server (no database, the real
 * Express app), the signed-in accounts it makes, and the synthetic apps that mount a real module
 * behind a real route for the failures only a deployment can produce (a database that is down, a
 * schema that is behind, another service refusing). Each probe returns `{ status, body }`; the test
 * checks the body against the catalogue, so a probe cannot assert a sentence the API does not write.
 */
module.exports = [
  {
    status: 400,
    code: 'VALIDATION_FAILED',
    request: 'POST /api/v1/auth/register with an address that is not an address',
    how: 'the lite server, the real route',
    run: (ctx) => ctx.lite('POST', '/api/v1/auth/register', {
      body: { name: 'Failure Probe', email: 'not-an-address', password: 'FailureProbe123!' },
    }),
  },
  {
    status: 400,
    code: 'BODY_NOT_JSON',
    request: 'POST /api/v1/auth/login with a body that does not parse',
    how: 'the lite server, the JSON parser in front of every route',
    run: (ctx) => ctx.lite('POST', '/api/v1/auth/login', { raw: '{"email": "a@b.co",}' }),
  },
  {
    status: 400,
    code: 'PARAM_NOT_SUPPORTED',
    request: 'GET /api/v1/jobs?all=1',
    how: 'the lite server, the ?all=1 gate in backend/app.js',
    run: (ctx) => ctx.lite('GET', '/api/v1/jobs?all=1'),
  },
  {
    status: 401,
    code: 'AUTH_REQUIRED',
    request: 'GET /api/v1/saves with no Authorization header',
    how: 'the lite server, the real route guard',
    run: (ctx) => ctx.lite('GET', '/api/v1/saves'),
  },
  {
    status: 401,
    code: 'AUTH_SESSION_UNKNOWN',
    request: 'GET /api/v1/saves with a token this server never issued',
    how: 'the lite server, the real route guard',
    run: (ctx) => ctx.lite('GET', '/api/v1/saves', { token: 'not-a-session-this-build-issued' }),
  },
  {
    status: 401,
    code: 'AUTH_BAD_CREDENTIALS',
    request: 'POST /api/v1/auth/login with the wrong password',
    how: 'the lite server, the real sign-in route',
    run: (ctx) => ctx.lite('POST', '/api/v1/auth/login', {
      body: { email: ctx.probeEmail, password: 'not-the-password' },
    }),
  },
  {
    status: 402,
    code: 'ALLOWANCE_EXHAUSTED',
    request: 'GET /api/v1/admin/pipeline/github while the GitHub API allowance for the token is spent',
    how: 'the real admin router over the real GitHub reader, with GitHub answering 403 "API rate limit exceeded"',
    run: (ctx) => ctx.githubReads(403, 'API rate limit exceeded for 203.0.113.9'),
  },
  {
    status: 403,
    code: 'FORBIDDEN_ROLE',
    request: 'GET /api/v1/admin/sync/status signed in as a student',
    how: 'the lite server, the real admin guard',
    run: async (ctx) => ctx.lite('GET', '/api/v1/admin/sync/status', { token: await ctx.student() }),
  },
  {
    status: 404,
    code: 'NOT_FOUND',
    request: 'GET /api/v1/profiles/aaaaaaaaaaaaaaaaaaaaaa',
    how: 'the lite server, the real public profile route',
    run: (ctx) => ctx.lite('GET', '/api/v1/profiles/aaaaaaaaaaaaaaaaaaaaaa'),
  },
  {
    status: 404,
    code: 'NO_ROUTE',
    request: 'GET /api/v1/does-not-exist',
    how: 'the lite server, the last handler under /api',
    run: (ctx) => ctx.lite('GET', '/api/v1/does-not-exist'),
  },
  {
    status: 409,
    code: 'CONFLICT',
    request: 'POST /api/v1/auth/register twice with the same address',
    how: 'the lite server, the real register route',
    run: async (ctx) => ctx.lite('POST', '/api/v1/auth/register', {
      body: { name: 'Failure Probe Twice', email: ctx.conflictEmail, password: 'FailureProbe123!' },
    }),
  },
  {
    status: 410,
    code: 'QUIZ_EXPIRED',
    request: 'POST /api/v1/completions with a quizId whose sitting window has passed',
    how: 'the real quiz grader behind a route, with a correctly signed but expired quizId',
    run: (ctx) => ctx.expiredQuiz(),
  },
  {
    status: 413,
    code: 'BODY_TOO_LARGE',
    request: 'POST /api/v1/auth/login with a 2 MB body',
    how: 'the lite server, the 1 MB JSON limit in backend/app.js',
    run: (ctx) => ctx.lite('POST', '/api/v1/auth/login', {
      raw: JSON.stringify({ email: 'a@b.co', password: 'x'.repeat(2 * 1024 * 1024) }),
    }),
  },
  {
    status: 415,
    code: 'UNSUPPORTED_MEDIA_TYPE',
    request: 'PUT /api/v1/roadmap signed in as a student, with Content-Type: text/plain',
    how: 'the lite server, the real roadmap route',
    run: async (ctx) => ctx.lite('PUT', '/api/v1/roadmap', { token: await ctx.student(), raw: 'plan=1', contentType: 'text/plain' }),
  },
  {
    status: 422,
    code: 'VERIFICATION_FAILED',
    request: 'POST /api/v1/courses/:id/verify signed in as a student, with a certificate that does not verify',
    how: 'the lite server, the real completion route',
    run: async (ctx) => ctx.lite('POST', `/api/v1/courses/${encodeURIComponent(ctx.courseId)}/verify`, {
      token: await ctx.student(),
      body: { verificationType: 'certificate_url', evidenceUrl: 'https://example.com/not-a-certificate' },
    }),
  },
  {
    status: 429,
    code: 'RATE_LIMITED',
    request: 'POST /api/v1/auth/login six times with the wrong password for one address',
    how: 'the lite server, the account limiter in backend/app.js',
    run: (ctx) => ctx.repeatLogin(),
  },
  {
    status: 500,
    code: 'INTERNAL',
    request: 'any route whose handler throws a plain Error',
    how: 'the real error handler behind a route that throws',
    run: (ctx) => ctx.thrown(new Error('probe: a handler failed')),
  },
  {
    status: 501,
    code: 'MODE_UNSUPPORTED',
    request: 'DELETE /api/v1/providers/1 signed in as an administrator, against a lite-mode server',
    how: 'the lite server, the real provider route',
    run: async (ctx) => ctx.lite('DELETE', '/api/v1/providers/1', { token: await ctx.admin() }),
  },
  {
    status: 502,
    code: 'UPSTREAM_FAILED',
    request: 'GET /api/v1/admin/pipeline/github while api.github.com answers 500',
    how: 'the real admin router over the real GitHub reader, with GitHub answering 500',
    run: (ctx) => ctx.githubReads(500, 'upstream is unwell'),
  },
  {
    status: 503,
    code: 'SCHEMA_BEHIND',
    request: 'any /api/v1 route on a database one migration behind this build',
    how: 'the real schema gate in front of a route, with the ledger injected',
    run: (ctx) => ctx.schemaBehind(),
  },
  {
    status: 503,
    code: 'DB_UNREACHABLE',
    request: 'any /api/v1 route with MySQL stopped',
    how: 'the real error handler behind a route whose driver refused the connection',
    run: (ctx) => ctx.thrown(Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:3306'), { code: 'ECONNREFUSED' })),
  },
  {
    status: 503,
    code: 'DEPENDENCY_DOWN',
    request: 'GET /api/v1/health with a dependency down',
    how: 'the real health router with the two database probes answering down',
    run: (ctx) => ctx.healthDown(),
  },
];
