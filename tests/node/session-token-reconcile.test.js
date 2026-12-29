'use strict';
/**
 * A browser that opened a page must not be told to sign in by every call it makes.
 *
 * The page gate serves a role's document on the session cookie (middleware/page-gate.js), and the
 * cookie carries the same token the API wants in the Authorization header (lib/session-cookie.js).
 * Those two copies can disagree: storage blocked or cleared, a "simulated-token-*" left behind by
 * the static build, a second tab that signed in and overwrote it. The page then opens - the gate
 * read the cookie - and /saves, /follows and /notifications all answer 401, which the person reads
 * as "signed in, and told to sign in".
 *
 * GET /auth/session-token is the answer to the one question the page cannot answer for itself. This
 * suite holds it to four properties: it returns the token the cookie already carries, it works on
 * the endpoints that were 401ing, it gives nothing without a live session, and it never turns a
 * simulated token or a revoked session into one.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');

process.env.TOKEN_SECRET = 'session-token-reconcile-suite-secret-32bytes!';
process.env.DATABASE_MODE = 'lite';
process.env.ALLOWED_ORIGINS = 'http://localhost:8080';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-session-token-${process.pid}.json`);

const server = require('../../backend/server');

function request({ method = 'GET', path: reqPath = '/', headers = {}, body = null }) {
    return new Promise((resolve, reject) => {
        const address = server.address();
        const payload = body ? JSON.stringify(body) : null;
        const reqHeaders = { ...headers };
        if (payload && !reqHeaders['Content-Type']) reqHeaders['Content-Type'] = 'application/json';
        if (payload && !reqHeaders['Content-Length']) reqHeaders['Content-Length'] = Buffer.byteLength(payload);
        const req = http.request(
            { hostname: '127.0.0.1', port: address.port, path: reqPath, method, headers: reqHeaders },
            (res) => {
                const chunks = [];
                res.on('data', (c) => chunks.push(c));
                res.on('end', () => {
                    const raw = Buffer.concat(chunks).toString('utf8');
                    let json = null;
                    try { json = JSON.parse(raw); } catch (err) { /* not json */ }
                    const setCookie = res.headers['set-cookie'] || [];
                    resolve({
                        status: res.statusCode,
                        headers: res.headers,
                        json,
                        cookie: setCookie.map((c) => String(c).split(';')[0]).join('; ')
                    });
                });
            }
        );
        req.on('error', reject);
        if (payload) req.write(payload);
        req.end();
    });
}

const STUDENT = { name: 'Cookie Session', email: 'cookie.session@test.com', password: 'Password123!' };
let issuedToken = '';
let sessionCookie = '';

before(async () => {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const registered = await request({
        method: 'POST',
        path: '/api/v1/auth/register',
        body: { ...STUDENT, role: 'student' }
    });
    assert.equal(registered.status, 201, 'the suite needs a signed-in student to start from');
    issuedToken = registered.json.token;
    sessionCookie = registered.cookie;
    assert.ok(sessionCookie.startsWith('hyt_session='), 'sign-in sets the page gate cookie beside the token');
});

after(async () => {
    await new Promise((resolve) => server.close(resolve));
    try { fs.unlinkSync(process.env.LITE_STATE_FILE); } catch (err) { /* nothing to clean */ }
});

test('the cookie hands the browser back the token it already carries', async () => {
    const res = await request({ path: '/api/v1/auth/session-token', headers: { Cookie: sessionCookie } });
    assert.equal(res.status, 200, 'a live session behind the cookie answers 200');
    assert.equal(res.json.token, issuedToken, 'the token returned is the one the cookie carries, not a new one');
    assert.match(String(res.headers['cache-control'] || ''), /no-store/, 'a token response must not be cached');
});

test('the returned token works on the endpoints that were answering 401', async () => {
    const res = await request({ path: '/api/v1/auth/session-token', headers: { Cookie: sessionCookie } });
    const token = res.json.token;
    for (const endpoint of ['/api/v1/saves', '/api/v1/follows', '/api/v1/notifications']) {
        const call = await request({ path: endpoint, headers: { Authorization: `Bearer ${token}` } });
        assert.equal(call.status, 200, `${endpoint} must answer 200 for the token the cookie handed back`);
    }
});

test('no cookie, no token', async () => {
    const res = await request({ path: '/api/v1/auth/session-token' });
    assert.equal(res.status, 401, 'without a cookie there is no session to hand back');
});

test('a simulated token in the cookie is not a session', async () => {
    const res = await request({
        path: '/api/v1/auth/session-token',
        headers: { Cookie: 'hyt_session=simulated-token-abc123' }
    });
    assert.equal(res.status, 401, 'the static build\'s client-side token must never come back as a server session');
});

test('a revoked session gives nothing back', async () => {
    const out = await request({
        method: 'POST',
        path: '/api/v1/auth/logout',
        headers: { Authorization: `Bearer ${issuedToken}` }
    });
    assert.equal(out.status, 200, 'sign-out ends the session server-side');
    const res = await request({ path: '/api/v1/auth/session-token', headers: { Cookie: sessionCookie } });
    assert.equal(res.status, 401, 'a cookie for an ended session must not mint a working token');
});
