'use strict';
/* Production mode on purpose: the address bucket is exempt on loopback outside production
   (backend/app.js), so the only way to exercise it over HTTP is to run as production does.
   The loopback exemption has its own suite, tests/rate-limit-loopback.test.js. */
process.env.NODE_ENV = 'production';
/* production refuses to start without one; this is a test constant, not a deployment secret */
process.env.TOKEN_SECRET = 'rate-limit-test-secret';
/**
 * The account endpoints are rate limited by two token buckets, and the demo accounts are not.
 *
 *   node --test --test-force-exit tests/rate-limit.test.js
 *
 * The numbers are the ones docs/api/contract.md §9 states, and the two buckets have different
 * jobs: the identifier bucket (capacity 3, refilled at ten per minute) protects an account from
 * credential stuffing, and the address bucket (capacity 20, refilled at sixty per minute) only
 * blunts a walk through many identifiers. A change that quietly tightened the address bucket back
 * to three would punish a family, an office or a test suite behind one NAT, so that it is looser
 * is asserted here rather than left to the comment.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-rate-limit-test-${process.pid}.json`);
process.env.SEED_DEMO_ADMIN = 'true';
process.env.LITE_ADMIN_PASSWORD = 'RateLimit-Test-2026!';
delete process.env.RATE_LIMIT_OFF;

const rateLimit = require('../../backend/lib/rate-limit');
const { createApp } = require('../../backend/app');

const IDENTITY = { capacity: 3, refillPerMinute: 10 };
const CLIENT = { capacity: 20, refillPerMinute: 60 };

let server;
let base;

test.before(async () => {
  const app = createApp({ mode: 'lite' });
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  try { fs.unlinkSync(process.env.LITE_STATE_FILE); } catch (err) { /* nothing to clean */ }
});

async function post(pathname, body) {
  const res = await fetch(base + pathname, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, retryAfter: res.headers.get('retry-after'), body: await res.json().catch(() => null) };
}

/* ── the buckets themselves ─────────────────────────────────────────────────────────────── */

test('the identifier bucket allows three and refuses the fourth', () => {
  const at = 1_000_000;
  const allowed = [1, 2, 3, 4].map(() => rateLimit.take('unit-id', { ...IDENTITY, at }).allowed);
  assert.deepEqual(allowed, [true, true, true, false]);
});

test('the identifier bucket refills one token every six seconds, continuously', () => {
  const at = 2_000_000;
  for (let i = 0; i < 3; i += 1) rateLimit.take('unit-wait', { ...IDENTITY, at });
  const blocked = rateLimit.take('unit-wait', { ...IDENTITY, at });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfter, 6, 'one token every six seconds at ten per minute');
  assert.equal(rateLimit.take('unit-wait', { ...IDENTITY, at: at + 5_999 }).allowed, false, 'a millisecond early is refused');
  assert.equal(rateLimit.take('unit-wait', { ...IDENTITY, at: at + 6_000 }).allowed, true, 'the token is there at six seconds');
  /* a window would let the whole burst back on a boundary; a bucket only returns what elapsed */
  const afterAMinute = [1, 2, 3, 4].map(() => rateLimit.take('unit-wait', { ...IDENTITY, at: at + 60_000 }).allowed);
  assert.deepEqual(afterAMinute, [true, true, true, false], 'a full bucket again after a minute, and only three');
});

test('the address bucket is looser than the identifier bucket, and stays that way', () => {
  const at = 3_000_000;
  const allowed = [];
  for (let i = 0; i < 21; i += 1) allowed.push(rateLimit.take('unit-client', { ...CLIENT, at }).allowed);
  assert.deepEqual(allowed.slice(0, 20), Array(20).fill(true), 'twenty from one address, not three');
  assert.equal(allowed[20], false, 'the twenty-first is refused');
  assert.equal(rateLimit.take('unit-client', { ...CLIENT, at }).retryAfter, 1, 'one token a second at sixty per minute');
  assert.equal(rateLimit.take('unit-client', { ...CLIENT, at: at + 1_000 }).allowed, true);
  /* the two buckets are configured differently, which is the property a future edit must not lose */
  assert.ok(CLIENT.capacity > IDENTITY.capacity * 4, 'the address bucket holds far more than the identifier bucket');
  assert.ok(CLIENT.refillPerMinute > IDENTITY.refillPerMinute * 4, 'and refills faster');
});

test('a bucket that has been idle is dropped by the sweep', () => {
  const at = 4_000_000;
  rateLimit.take('unit-stale', { ...IDENTITY, at });
  rateLimit.sweep(at + 60 * 60 * 1000);
  assert.equal(rateLimit.take('unit-stale', { ...IDENTITY, at: at + 60 * 60 * 1000 }).allowed, true);
});

/* ── the words the refusal is written in ────────────────────────────────────────────────── */

test('one second reads as one second, and nothing reads as "1 seconds"', () => {
  /* The refusal the tight bucket produces first is ten seconds, but the address bucket refills at
     one a second, so "1 second" is a sentence a person really meets - at the moment they are
     being refused, which is the worst moment to look like a bug. */
  assert.equal(rateLimit.waitPhrase(1), '1 second');
  assert.equal(rateLimit.waitPhrase(2), '2 seconds');
  assert.equal(rateLimit.waitPhrase(6), '6 seconds');
  assert.equal(rateLimit.waitPhrase(10), '10 seconds');
  assert.equal(rateLimit.waitPhrase(59), '59 seconds');
  for (const seconds of [1, 2, 6, 10, 59]) {
    assert.ok(!/1 seconds/.test(rateLimit.waitPhrase(seconds)), `${seconds} does not say "1 seconds"`);
  }
});

test('the counter keeps its manners if it ever reaches minutes', () => {
  assert.equal(rateLimit.waitPhrase(60), '1 minute');
  assert.equal(rateLimit.waitPhrase(61), '1 minute 1 second');
  assert.equal(rateLimit.waitPhrase(90), '1 minute 30 seconds');
  assert.equal(rateLimit.waitPhrase(120), '2 minutes');
  assert.equal(rateLimit.waitPhrase(125), '2 minutes 5 seconds');
  assert.equal(rateLimit.waitPhrase(3600), '60 minutes', 'an hour is still minutes, and still plural-correct');
});

test('a counter that is not a number still answers a whole second', () => {
  for (const value of [0, 0.4, -3, undefined, null, 'nonsense']) {
    assert.equal(rateLimit.waitPhrase(value), '1 second', `${value} is answered as one second`);
  }
});

/* ── the wiring ─────────────────────────────────────────────────────────────────────────── */

test('one address is refused with a 429 and a Retry-After once its bucket is spent', async () => {
  /* The pair bucket holds five now, not three, and it is spent only when an attempt fails: the
     point of the change is that a correct password is never refused, and a wider bucket on the
     pair is what pays for the check happening before the password is verified. */
  const email = `nobody-${Date.now()}@example.com`;
  const statuses = [];
  for (let i = 0; i < 6; i += 1) statuses.push((await post('/api/v1/auth/login', { email, password: `wrong-${i}` })).status);
  assert.deepEqual(statuses, [401, 401, 401, 401, 401, 429], `five attempts then the bucket is empty, got ${statuses}`);
  const blocked = await post('/api/v1/auth/login', { email, password: 'wrong-again' });
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.retryAfter) >= 1 && Number(blocked.retryAfter) <= 10, `Retry-After ${blocked.retryAfter}`);
  assert.match(String(blocked.body && blocked.body.message), /Too many attempts/);
  assert.equal(blocked.body.retryAfter, Number(blocked.retryAfter));
});

test('one client address can attempt twenty identifiers before it is refused', async () => {
  /* /auth/forgot, so the identifier buckets of the sign-in test above are not involved: twenty
     different addresses from one client is the case an office or a test suite makes. */
  const stamp = Date.now();
  const statuses = [];
  for (let i = 0; i < 21; i += 1) statuses.push((await post('/api/v1/auth/forgot', { email: `walk-${stamp}-${i}@example.com` })).status);
  assert.deepEqual(statuses.slice(0, 20), Array(20).fill(200), `twenty from one address, got ${statuses}`);
  assert.equal(statuses[20], 429, `the twenty-first is refused, got ${statuses}`);
});

test('the refusal a person actually reads is written in whole words', async () => {
  /* The address bucket refills at one a second, so this is the refusal that used to read
     "Try again in 1 seconds" - the one second case, over HTTP, in the sentence the card prints.
     The buckets are swept first: the walk above spends the same address bucket, and this assertion
     is about the words, not about how much of the minute the previous test used. */
  rateLimit.sweep(Date.now() + 60 * 60 * 1000);
  const stamp = Date.now();
  let last;
  for (let i = 0; i < 21; i += 1) last = await post('/api/v1/auth/forgot', { email: `words-${stamp}-${i}@example.com` });
  assert.equal(last.status, 429);
  assert.equal(last.body.retryAfter, 1, `the address bucket has one second to wait, got ${last.body.retryAfter}`);
  assert.equal(last.body.message, 'Too many attempts. Try again in 1 second.');
  assert.equal(last.body.error, last.body.message, 'the two fields carry the same sentence');
  assert.ok(!/1 seconds/.test(String(last.body.message)), 'and it does not say "1 seconds"');
});

test('the seeded demo student cannot be locked out of the demo', async () => {
  const statuses = [];
  for (let i = 0; i < 40; i += 1) {
    statuses.push((await post('/api/v1/auth/login', { email: 'student@huntyourtrack.local', password: 'HuntYourTrack2026!' })).status);
  }
  assert.deepEqual([...new Set(statuses)], [200], `40 demo sign-ins, statuses ${[...new Set(statuses)]}`);
});
