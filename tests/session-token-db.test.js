'use strict';
/**
 * The cookie-to-token reconcile, against MySQL and MongoDB: the mode the person was signed in on
 * when he hit it.
 *
 * tests/session-token-reconcile.test.js holds the same rule on the lite store. This one exists
 * because the failure was reported on a full-mode stack, and the two modes answer the gate from
 * different places: lite reads its JSON store, full mode resolves the cookie's token through
 * middleware/auth.js resolveToken, which is a MySQL query. A test on the lite path alone would not
 * have touched the code that was actually failing.
 *
 * The sequence is the one he described: sign in, then call the endpoints that answered 401, using
 * only the cookie the page gate had. The account it registers is deleted again in the same test, so
 * it leaves no row for another suite to count.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');

process.env.TOKEN_SECRET = process.env.TOKEN_SECRET || 'session-token-db-suite-secret-32bytes!!';
process.env.DATABASE_MODE = 'full';
process.env.NODE_ENV = process.env.NODE_ENV || 'test';

const server = require('../backend/server');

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

const EMAIL = `session.token.${crypto.randomBytes(4).toString('hex')}@test.invalid`;
const PASSWORD = 'SessionToken123!';
let issuedToken = '';
let sessionCookie = '';

before(async () => {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
});

after(async () => {
    await new Promise((resolve) => server.close(resolve));
});

test('a full-mode session cookie hands the browser back a token its account endpoints accept', async () => {
    try {
        const registered = await request({
            method: 'POST',
            path: '/api/v1/auth/register',
            body: { name: 'Session Token', email: EMAIL, password: PASSWORD, role: 'student' }
        });
        assert.equal(registered.status, 201, `registering ${EMAIL} must answer 201, not ${registered.status}: ${JSON.stringify(registered.json)}`);
        issuedToken = registered.json.token;
        sessionCookie = registered.cookie;
        assert.ok(sessionCookie.startsWith('hyt_session='), 'sign-in sets the page gate cookie beside the token');

        /* What the browser does when its stored copy of the token is gone: nothing but the cookie. */
        const handedBack = await request({ path: '/api/v1/auth/session-token', headers: { Cookie: sessionCookie } });
        assert.equal(handedBack.status, 200, 'a live session behind the cookie answers 200');
        assert.equal(handedBack.json.token, issuedToken, 'the token returned is the one the cookie carries');
        assert.match(String(handedBack.headers['cache-control'] || ''), /no-store/);

        for (const endpoint of ['/api/v1/saves', '/api/v1/follows', '/api/v1/notifications']) {
            const call = await request({ path: endpoint, headers: { Authorization: `Bearer ${handedBack.json.token}` } });
            assert.equal(call.status, 200, `${endpoint} must answer 200 for the token the cookie handed back`);
        }

        const anonymous = await request({ path: '/api/v1/auth/session-token' });
        assert.equal(anonymous.status, 401, 'without a cookie there is no session to hand back');

        const simulated = await request({
            path: '/api/v1/auth/session-token',
            headers: { Cookie: 'hyt_session=simulated-token-abc123' }
        });
        assert.equal(simulated.status, 401, 'a simulated token is never a server session');
    } finally {
        /* Leave no row behind: other suites count users, and this one is not part of any fixture. */
        if (issuedToken) {
            await request({
                method: 'DELETE',
                path: '/api/v1/auth/account',
                headers: { Authorization: `Bearer ${issuedToken}` },
                body: { password: PASSWORD }
            }).catch(() => null);
        }
    }
});

// SCRATCH - THIS LINE IS THE PROOF AND IT COMES OUT WITH THIS BRANCH.
// The step added to job 8 exists so a database spec that fails makes the job fail. A step that has
// only ever been green has not been shown to be able to do that, so this assertion fails on purpose
// and the run's log has to name this file and its non-zero exit.
test('scratch: the database suite step can go red', () => {
  assert.equal(1, 2, 'deliberate failure: proves the job-8 database step fails a red spec');
});
