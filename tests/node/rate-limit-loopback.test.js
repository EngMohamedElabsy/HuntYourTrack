'use strict';
/* Development mode on purpose: the address bucket is exempt on loopback and private ranges when
   the server is not in production (backend/app.js), so that the repo's own suites are not fighting
   a limiter they are meant to exercise. The identifier bucket still applies to them. */
process.env.NODE_ENV = 'development';
/**
 * Loopback is exempt from the address bucket outside production, and only from that bucket.
 *
 *   node --test --test-force-exit tests/rate-limit-loopback.test.js
 *
 * A suite signs several accounts in from one address inside a few seconds. At the address bucket's
 * capacity of twenty that is fine, but a suite that signs in more is not an attacker, and neither
 * is a family behind one router. So the address bucket does not see loopback outside production.
 * The identifier bucket does: it protects the account, and exempting it would make the limit a
 * thing the suites claim to have but never touch.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-rate-limit-loopback-${process.pid}.json`);
process.env.SEED_DEMO_ADMIN = 'true';
process.env.LITE_ADMIN_PASSWORD = 'RateLimit-Test-2026!';
delete process.env.RATE_LIMIT_OFF;

const { createApp } = require('../../backend/app');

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
  return { status: res.status, retryAfter: res.headers.get('retry-after') };
}

test('thirty sign-ins from loopback with thirty addresses are all answered', async () => {
  const stamp = Date.now();
  const statuses = [];
  for (let i = 0; i < 30; i += 1) {
    statuses.push((await post('/api/v1/auth/login', { email: `suite-${stamp}-${i}@example.com`, password: 'wrong' })).status);
  }
  assert.deepEqual([...new Set(statuses)], [401], `thirty addresses, no 429 among them, got ${[...new Set(statuses)]}`);
});

test('one address from loopback is still limited, five then refused', async () => {
  /* The pair bucket holds five now and is spent only when an attempt fails, so that a correct
     password is never refused because someone else was guessing at the same address. The property
     this test holds is unchanged: the development exemption for loopback covers the client bucket
     and not the buckets that stop guessing. */
  const email = `suite-${Date.now()}-same@example.com`;
  const statuses = [];
  for (let i = 0; i < 6; i += 1) statuses.push((await post('/api/v1/auth/login', { email, password: `wrong-${i}` })).status);
  assert.deepEqual(statuses, [401, 401, 401, 401, 401, 429], `the pair bucket applies to loopback too, got ${statuses}`);
});
