'use strict';
/**
 * The page verifier has a mode that can see a signed-in page (US880).
 *
 *   node --test --test-force-exit tests/verify-pages-live.test.js
 *
 * scripts/ci/verify-pages.js opened every page in a fresh context with no storage state, so a
 * green run said nothing about the admin console, the student dashboard or the provider page -
 * which is how a wrong-account sign-in form sat in the product through green runs. It also
 * advertised `npm run verify:pages`, which package.json did not have, and it ran the whole
 * in-page route walk under --no-routes only to throw the result away.
 *
 * What is proved here is everything that can be proved without a browser or a database: the
 * refusal that keeps --live on loopback, the refusal that keeps it off a lite stack, the sign-in
 * that mints the two things a page reads (the token and the page gate's cookie), the storage
 * state those become, the three seats and where each one lands, the rule that decides what a run
 * of measurements means in each mode, and the --no-routes gate. The browser half - opening the
 * seat's own screen - needs a full stack, so it is what `npm run verify:pages -- --live` is for.
 */
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = require('../paths').ROOT;
const verifier = require('../../scripts/ci/verify-pages.js');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

/** A stack that answers exactly what a test needs, on loopback, for the length of one test. */
function fakeStack(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      const base = `http://127.0.0.1:${server.address().port}`;
      resolve({ base, close: () => new Promise((done) => server.close(done)) });
    });
  });
}

const fullMode = {
  status: 'ok',
  db: { mysql: { connected: true }, mongodb: { connected: true } },
};

test('the verify:pages script the header promises exists, and runs this file', () => {
  const script = String(pkg.scripts['verify:pages'] || '');
  assert.match(script, /scripts\/ci\/verify-pages\.js/,
    'package.json has no verify:pages script, which is what the header told a reader to run');
  assert.ok(fs.existsSync(path.join(ROOT, 'scripts', 'ci', 'verify-pages.js')));
  const header = fs.readFileSync(path.join(ROOT, 'scripts', 'ci', 'verify-pages.js'), 'utf8').split('*/')[0];
  assert.match(header, /npm run verify:pages/, 'the header still names the command a reader types');
  assert.match(header, /--live/, 'the header names the mode that signs in');
});

test('--live refuses any address that is not this machine', async () => {
  await assert.rejects(verifier.preflightLive('http://192.168.1.10:3000'), /not a loopback address/);
  await assert.rejects(verifier.preflightLive('https://huntyourtrack.example.com'), /not a loopback address/);
  assert.equal(verifier.isLoopback('http://127.0.0.1:3000'), true);
  assert.equal(verifier.isLoopback('http://localhost:3000'), true);
  assert.equal(verifier.isLoopback('http://[::1]:3000'), true);
  assert.equal(verifier.isLoopback('https://huntyourtrack.example.com'), false);
});

test('--live refuses a stack that is not full mode, and says which dependency is missing', async () => {
  const lite = await fakeStack((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', db: { mysql: { connected: false }, mongodb: { connected: true } } }));
  });
  try {
    await assert.rejects(verifier.preflightLive(lite.base), /full-mode stack[\s\S]*MySQL down/);
  } finally { await lite.close(); }

  const degraded = await fakeStack((req, res) => {
    res.writeHead(503, { 'content-type': 'application/json' });
    res.end(JSON.stringify({
      status: 'degraded',
      db: { mysql: { connected: false }, mongodb: { connected: true } },
      problem: 'MySQL is not reachable: no answer',
    }));
  });
  try {
    await assert.rejects(verifier.preflightLive(degraded.base), /degraded[\s\S]*MySQL is not reachable/);
  } finally { await degraded.close(); }
});

test('--live refuses an address that is not this API, and one that answers nothing', async () => {
  const notApi = await fakeStack((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<!doctype html><title>HuntYourTrack</title>');
  });
  try {
    await assert.rejects(verifier.preflightLive(notApi.base), /not this API/);
  } finally { await notApi.close(); }

  const closed = await fakeStack((req, res) => { res.writeHead(200); res.end('{}'); });
  const deadBase = closed.base;
  await closed.close();
  await assert.rejects(verifier.preflightLive(deadBase), /could not reach[\s\S]*start:full|Start the stack first/i);
});

test('--live goes ahead on a full-mode stack', async () => {
  const full = await fakeStack((req, res) => {
    assert.equal(req.url, '/api/v1/health');
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(fullMode));
  });
  try {
    const health = await verifier.preflightLive(full.base);
    assert.equal(health.status, 'ok');
  } finally { await full.close(); }
});

test('--preflight-only belongs to --live, and --live defaults to the loopback stack', () => {
  assert.throws(() => verifier.parseArgs(['--preflight-only']), /part of --live/);
  assert.equal(verifier.parseArgs(['--live']).baseUrl, 'http://127.0.0.1:3000');
  const both = verifier.parseArgs(['--live', '--preflight-only', '--base-url', 'http://127.0.0.1:4000']);
  assert.equal(both.live, true);
  assert.equal(both.preflightOnly, true);
  assert.equal(both.baseUrl, 'http://127.0.0.1:4000');
});

test('the seats are the three the pages have, and the password is the seed\'s rule', () => {
  const { demoPasswordPlan } = require('../../backend/lib/seed-password');
  const expected = demoPasswordPlan({
    NODE_ENV: process.env.NODE_ENV,
    DEMO_PASSWORD: String(process.env.TEST_ACCOUNT_PASSWORD || process.env.DEMO_PASSWORD || ''),
  }).value;
  const seats = verifier.seatPlan();
  assert.deepEqual(seats.map((s) => s.name), ['admin', 'student', 'provider']);
  assert.deepEqual(seats.map((s) => s.page), ['/pages/admin.html', '/pages/student.html', '/pages/provider.html']);
  for (const seat of seats) {
    assert.match(seat.email, /@/, `${seat.name} has an address to sign in with`);
    assert.equal(seat.password, expected, `${seat.name} gets the password the seed gives it`);
    assert.ok(seat.section || seat.selector, `${seat.name} names the screen it has to show`);
    assert.ok(fs.existsSync(path.join(ROOT, 'frontend', seat.page)), `${seat.page} is a page that ships`);
  }
  const admin = seats.find((s) => s.name === 'admin');
  assert.equal(admin.email, 'youssef.kamal@example.com', 'the administrator is the seat the demo accounts name');
});

test('signing in keeps both things a page reads: the token and the page gate cookie', async () => {
  const login = await fakeStack((req, res) => {
    assert.equal(req.method, 'POST');
    assert.equal(req.url, '/api/v1/auth/login');
    let raw = '';
    req.on('data', (d) => { raw += d; });
    req.on('end', () => {
      const body = JSON.parse(raw);
      assert.equal(body.email, 'youssef.kamal@example.com');
      assert.ok(String(body.password).length > 0, 'the seat password was sent');
      res.writeHead(200, {
        'content-type': 'application/json',
        'set-cookie': `hyt_session=${encodeURIComponent('sess-abc')}; Path=/; HttpOnly; SameSite=Lax`,
      });
      res.end(JSON.stringify({
        success: true,
        token: 'tok-123',
        user: { id: 1, email: body.email, full_name: 'Youssef Kamal', role: 'admin' },
      }));
    });
  });
  try {
    const seat = verifier.seatPlan()[0];
    const session = await verifier.signIn(login.base, seat);
    assert.equal(session.token, 'tok-123');
    assert.equal(session.cookie, 'sess-abc');

    const state = verifier.sessionState(login.base, session);
    assert.equal(state.cookies.length, 1);
    assert.equal(state.cookies[0].name, verifier.COOKIE_NAME);
    assert.equal(state.cookies[0].value, 'sess-abc');
    assert.equal(state.cookies[0].domain, '127.0.0.1');
    const stored = state.origins[0].localStorage.find((e) => e.name === verifier.TOKEN_KEY);
    assert.equal(stored.value, 'tok-123', 'the front end reads hyt_token out of localStorage');
    const user = state.origins[0].localStorage.find((e) => e.name === verifier.USER_KEY);
    assert.equal(JSON.parse(user.value).full_name, 'Youssef Kamal');
  } finally { await login.close(); }
});

test('a refused sign-in and a sign-in with no cookie both stop the run, naming the seat', async () => {
  const refused = await fakeStack((req, res) => {
    res.writeHead(401, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ message: 'Invalid email or password.' }));
  });
  try {
    const seat = verifier.seatPlan()[0];
    await assert.rejects(verifier.signIn(refused.base, seat), /admin seat[\s\S]*401[\s\S]*Invalid email or password/);
  } finally { await refused.close(); }

  const noCookie = await fakeStack((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ success: true, token: 'tok-123', user: { email: 'x@y.z' } }));
  });
  try {
    const seat = verifier.seatPlan()[0];
    await assert.rejects(verifier.signIn(noCookie.base, seat), /no hyt_session cookie/);
  } finally { await noCookie.close(); }
});

test('a run says what it means: static excuses an absent API, live does not', () => {
  const empty = () => ({
    page: '/pages/student.html',
    status: 'pass',
    failures: ['<main> renders empty (0 chars of visible text, expected at least 40)'],
    api: ['500 /api/v1/courses'],
    routes: [],
  });

  const staticRun = verifier.verdict(empty(), { live: false });
  assert.equal(staticRun.status, 'skip', 'the static host has no API, and says so instead of passing');
  assert.ok(staticRun.skipReason);

  const liveRun = verifier.verdict(empty(), { live: true });
  assert.equal(liveRun.status, 'fail', 'under --live there is a server, so an empty page is a failure');
  assert.ok(liveRun.failures.some((f) => /API 500 \/api\/v1\/courses/.test(f)),
    'the API failure is carried as a failure, not a note');

  const clean = verifier.verdict({ page: '/pages/admin.html', status: 'pass', failures: [], api: [], routes: [] }, { live: true });
  assert.equal(clean.status, 'pass');

  const consoleError = verifier.verdict({
    page: '/pages/admin.html', status: 'pass', failures: ['console error: TypeError: x is not a function'], api: [], routes: [],
  }, { live: false });
  assert.equal(consoleError.status, 'fail', 'a console error is never excused by the missing API');

  const badRoute = verifier.verdict({
    page: '/pages/admin.html',
    status: 'pass',
    failures: [],
    api: [],
    routes: [{ route: '/pages/admin.html#people', status: 'pass', failures: [], api: ['404 /api/v1/admin/users'], external: [], notes: [] }],
  }, { live: true });
  assert.equal(badRoute.status, 'fail', 'a section whose own API call failed fails the run');
  assert.equal(badRoute.routes[0].status, 'fail');
});

test('--no-routes skips the walk instead of throwing its result away', () => {
  assert.deepEqual(verifier.routesFor({ routes: false }, '/pages/admin.html'), []);
  const walked = verifier.routesFor({ routes: true }, '/pages/admin.html');
  assert.ok(walked.length > 0, 'the admin console has sections to walk');
  assert.ok(walked.includes('overview'));
});
