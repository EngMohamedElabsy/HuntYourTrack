'use strict';
/**
 * Who pays for a failed sign-in.
 *
 * The limiter used to spend a token before the password was checked, so four wrong attempts against
 * an address - from anywhere, for free - refused the next attempt for about six seconds, including
 * the one with the right password. Measured on one account: 401 401 401 429, then the correct
 * password also 429, from the same address and from another one. That is a lockout anyone who knows
 * an address can renew indefinitely.
 *
 * Now the buckets are asked before the password is verified and spent only when the attempt fails,
 * so a correct password is never refused because someone else was guessing. Two buckets stop the
 * guessing: one keyed on address plus email, one on the email alone.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.TOKEN_SECRET = process.env.TOKEN_SECRET || 'limiter-test-secret-32bytes-min!!';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-limiter-${process.pid}.json`);
process.env.TRUST_PROXY = 'true'; // so a test can stand in for several client addresses
delete process.env.RATE_LIMIT_OFF;

const { createApp } = require('../../backend/app');
const rateLimit = require('../../backend/lib/rate-limit');

let counter = 0;
async function freshAccount(origin) {
    counter += 1;
    const email = `limiter${Date.now()}${counter}@hyt.test`;
    const res = await fetch(`${origin}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `198.51.100.${counter}` },
        body: JSON.stringify({ name: 'Limiter Probe', email, password: 'ProbePass123!', role: 'student' }),
    });
    assert.equal(res.status, 201, 'the fixture account registers');
    return email;
}

const login = (origin, email, password, address = '203.0.113.5') => fetch(`${origin}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': address },
    body: JSON.stringify({ email, password }),
});

test('a correct password is not refused because someone else was guessing', async (t) => {
    const app = createApp({ mode: 'lite' });
    const server = app.listen(0);
    const origin = `http://127.0.0.1:${server.address().port}`;
    t.after(() => server.close());
    rateLimit.sweep(Date.now() + 60 * 60 * 1000);

    const email = await freshAccount(origin);
    for (let i = 0; i < 4; i += 1) {
        const wrong = await login(origin, email, 'WrongPass123!');
        assert.equal(wrong.status, 401, `attempt ${i + 1} is simply wrong`);
    }
    const right = await login(origin, email, 'ProbePass123!');
    assert.equal(right.status, 200, 'and the owner signs in on the fifth try, which used to be a 429');
});

test('one address guessing at one account is stopped quickly', async (t) => {
    const app = createApp({ mode: 'lite' });
    const server = app.listen(0);
    const origin = `http://127.0.0.1:${server.address().port}`;
    t.after(() => server.close());
    rateLimit.sweep(Date.now() + 60 * 60 * 1000);

    const email = await freshAccount(origin);
    const codes = [];
    for (let i = 0; i < 7; i += 1) {
        codes.push((await login(origin, email, 'WrongPass123!', '203.0.113.9')).status);
    }
    assert.deepEqual(codes.slice(0, 5), [401, 401, 401, 401, 401], 'five tries are answered as wrong');
    assert.equal(codes[5], 429, 'the sixth is refused: the tight bucket is address plus email');
});

test('many addresses guessing at one account are still slowed', async (t) => {
    const app = createApp({ mode: 'lite' });
    const server = app.listen(0);
    const origin = `http://127.0.0.1:${server.address().port}`;
    t.after(() => server.close());
    rateLimit.sweep(Date.now() + 60 * 60 * 1000);

    const email = await freshAccount(origin);
    const codes = [];
    for (let i = 0; i < 12; i += 1) {
        codes.push((await login(origin, email, 'WrongPass123!', `192.0.2.${i + 1}`)).status);
    }
    assert.equal(codes.slice(0, 10).every((c) => c === 401), true, 'the first ten are answered as wrong');
    assert.equal(codes[10], 429, 'the eleventh is refused: the loose bucket is the address alone');
    assert.equal(codes[11], 429);
});

test('the dev exemption for a loopback client does not exempt the buckets that stop guessing', async (t) => {
    /* The client bucket is exempt on loopback outside production so the suites can sign several
       accounts in from one address. The tight and loose buckets are not: they are what stands
       between an attacker and an account. */
    const app = createApp({ mode: 'lite' });
    const server = app.listen(0);
    const origin = `http://127.0.0.1:${server.address().port}`;
    t.after(() => server.close());
    rateLimit.sweep(Date.now() + 60 * 60 * 1000);

    const email = await freshAccount(origin);
    const codes = [];
    for (let i = 0; i < 7; i += 1) {
        codes.push((await login(origin, email, 'WrongPass123!', '127.0.0.1')).status);
    }
    assert.equal(codes[5], 429, 'a loopback client is still stopped by the pair bucket');
});
