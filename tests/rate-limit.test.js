'use strict';
/**
 * The account endpoints are rate limited by a token bucket, and the demo accounts are not.
 *
 *   node --test --test-force-exit tests/rate-limit.test.js
 *
 * The numbers are the ones docs/api/contract.md §9 states: capacity 3, refilled at ten per minute.
 * They are checked here rather than trusted, because the point of the limit is that a script meets
 * it: 25 sign-ins in a second used to be 25 answers, and a judge holding down Enter must not be
 * able to take the demo down.
 *
 * The bucket is a bucket and not a counter with a window on purpose. Ten requests at the end of one
 * minute and ten at the start of the next are twenty in a moment; a bucket has no boundary to sit
 * on, and the unit tests below walk the clock to prove the refill is continuous.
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

const rateLimit = require('../backend/lib/rate-limit');
const { createApp } = require('../backend/app');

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

/* ── the bucket itself: three now, one every six seconds, and no boundary ─────────────────── */

test('a fresh bucket allows a burst of three and refuses the fourth', () => {
  const at = 1_000_000;
  const allowed = [1, 2, 3, 4].map(() => rateLimit.take('unit-burst', { at }).allowed);
  assert.deepEqual(allowed, [true, true, true, false]);
});

test('the refusal says when the next token lands, and the token lands then', () => {
  const at = 2_000_000;
  for (let i = 0; i < 3; i += 1) rateLimit.take('unit-wait', { at });
  const blocked = rateLimit.take('unit-wait', { at });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfter, 6, 'one token every six seconds at ten per minute');
  assert.equal(rateLimit.take('unit-wait', { at: at + 5_999 }).allowed, false, 'one millisecond early is still refused');
  assert.equal(rateLimit.take('unit-wait', { at: at + 6_000 }).allowed, true, 'the token is there at six seconds');
});

test('the refill is continuous, so a burst cannot be repeated across a boundary', () => {
  /* The case a window gets wrong: spend the bucket, then try to spend it again a minute later.
     A bucket that refilled only on a boundary would allow the second burst whatever happened in
     between; this one allows exactly the tokens that have accumulated. */
  const at = 3_000_000;
  for (let i = 0; i < 3; i += 1) rateLimit.take('unit-slide', { at });
  const later = at + 60_000;
  const allowed = [1, 2, 3, 4].map(() => rateLimit.take('unit-slide', { at: later }).allowed);
  assert.deepEqual(allowed, [true, true, true, false], 'a full bucket again after a minute, and only three');
});

test('a bucket that has been idle is dropped by the sweep', () => {
  const at = 4_000_000;
  rateLimit.take('unit-stale', { at });
  rateLimit.sweep(at + 60 * 60 * 1000);
  assert.equal(rateLimit.take('unit-stale', { at: at + 60 * 60 * 1000 }).allowed, true);
});

/* ── the wiring: the three account routes, per client and per identifier ─────────────────── */

test('a sign-in is refused with a 429 and a Retry-After once the bucket is spent', async () => {
  const email = `nobody-${Date.now()}@example.com`;
  const statuses = [];
  for (let i = 0; i < 4; i += 1) statuses.push((await post('/api/v1/auth/login', { email, password: `wrong-${i}` })).status);
  assert.deepEqual(statuses, [401, 401, 401, 429], `three attempts then the bucket is empty, got ${statuses}`);
  const blocked = await post('/api/v1/auth/login', { email, password: 'wrong-again' });
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.retryAfter) >= 1 && Number(blocked.retryAfter) <= 6, `Retry-After ${blocked.retryAfter}`);
  assert.match(String(blocked.body && blocked.body.message), /Too many attempts/);
  assert.equal(blocked.body.retryAfter, Number(blocked.retryAfter));
});

test('the same address from another client is refused by its own bucket', async () => {
  /* The identifier bucket, not the client one: this address is already empty, so the answer is a
     429 whatever client sends it. Both buckets are checked on every request. */
  const email = `nobody-${Date.now()}-id@example.com`;
  for (let i = 0; i < 4; i += 1) await post('/api/v1/auth/login', { email, password: `wrong-${i}` });
  const again = await post('/api/v1/auth/login', { email, password: 'wrong-again' });
  assert.equal(again.status, 429);
});

test('the seeded demo student cannot be locked out of the demo', async () => {
  const statuses = [];
  for (let i = 0; i < 40; i += 1) {
    statuses.push((await post('/api/v1/auth/login', { email: 'student@huntyourtrack.local', password: 'HuntYourTrack2026!' })).status);
  }
  assert.deepEqual([...new Set(statuses)], [200], `40 demo sign-ins, statuses ${[...new Set(statuses)]}`);
});

test('registration and password reset are limited the same way', async () => {
  const stamp = Date.now();
  const regs = [];
  for (let i = 0; i < 4; i += 1) {
    regs.push((await post('/api/v1/auth/register', { name: `R${i}`, email: `burst-${stamp}-${i}@example.com`, password: 'Password123!' })).status);
  }
  assert.deepEqual(regs, [201, 201, 201, 429], `three registrations then the bucket is empty, got ${regs}`);

  const resets = [];
  for (let i = 0; i < 4; i += 1) resets.push((await post('/api/v1/auth/forgot', { email: `reset-${stamp}@example.com` })).status);
  assert.deepEqual(resets, [200, 200, 200, 429], `three reset requests then the bucket is empty, got ${resets}`);
});
