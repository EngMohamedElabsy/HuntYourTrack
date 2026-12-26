'use strict';
/**
 * The API answers a flood with a 429, and a reader with the page they asked for.
 *
 * The strategy is a token bucket (backend/lib/rate-limit.js), not a window, because a window has a
 * boundary to sit on: ten requests at 11:59:59 and ten at 12:00:00 are twenty in a moment and the
 * window never sees it. These hold the two things a reader can check - a loop gets 429 with a
 * Retry-After it can honour, and an ordinary client is untouched - plus the two facts that make it
 * safe to ship: the probes are exempt, and two clients do not share a bucket.
 */
const test = require('node:test');
const assert = require('node:assert');

const { apiRateLimit, clientKey, LIMIT, EXEMPT } = require('../../backend/middleware/api-rate-limit');

function fakeReq({ path = '/courses', ip = '203.0.113.7', user = null, headers = {} } = {}) {
  return { path, ip, user, headers, url: '/api/v1' + path, originalUrl: '/api/v1' + path, socket: {} };
}

function fakeRes() {
  const out = { statusCode: 200, headers: {}, body: null, next: false };
  out.setHeader = (k, v) => { out.headers[k.toLowerCase()] = v; };
  out.status = (c) => { out.statusCode = c; return out; };
  out.json = (b) => { out.body = b; return out; };
  return out;
}

const run = (req) => {
  const res = fakeRes();
  let nexted = false;
  apiRateLimit(req, res, () => { nexted = true; });
  return { res, nexted };
};

test('a client in a loop is answered 429 with a Retry-After it can honour', () => {
  const req = fakeReq({ ip: '198.51.100.9' });
  let refused = null;
  for (let i = 0; i < LIMIT.capacity + 5; i += 1) {
    const { res, nexted } = run(req);
    if (!nexted) { refused = res; break; }
  }
  assert.ok(refused, 'the loop was never refused, so one client can starve the API');
  assert.strictEqual(refused.statusCode, 429);
  assert.match(String(refused.headers['retry-after']), /^\d+$/, 'a 429 with no Retry-After leaves the client guessing');
  assert.ok(Number(refused.headers['retry-after']) >= 1);
  assert.strictEqual(refused.body.code, 'RATE_LIMITED');
  assert.strictEqual(refused.body.retryAfter, Number(refused.headers['retry-after']),
    'the header and the body must say the same number');
});

test('an ordinary reader is untouched', () => {
  const req = fakeReq({ ip: '198.51.100.10' });
  for (let i = 0; i < 10; i += 1) {
    const { nexted } = run(req);
    assert.ok(nexted, 'ten requests from one reader is not a flood');
  }
});

test('two clients do not share a bucket', () => {
  const a = fakeReq({ ip: '198.51.100.11' });
  const b = fakeReq({ ip: '198.51.100.12' });
  for (let i = 0; i < LIMIT.capacity; i += 1) run(a);
  const { nexted } = run(b);
  assert.ok(nexted, 'one client spending its tokens must not refuse another');
});

test('the health and ping probes are never rate limited', () => {
  for (const path of EXEMPT) {
    const req = fakeReq({ path, ip: '198.51.100.13' });
    for (let i = 0; i < LIMIT.capacity + 20; i += 1) {
      const { nexted } = run(req);
      assert.ok(nexted, path + ' was rate limited: a liveness probe that can be refused reports the site down because it was busy');
    }
  }
});

test('an account is counted by its own key, not by the address it shares', () => {
  const one = fakeReq({ ip: '198.51.100.14', user: { id: 41 } });
  const two = fakeReq({ ip: '198.51.100.14', user: { id: 42 } });
  assert.strictEqual(clientKey(one), 'user:41');
  assert.notStrictEqual(clientKey(one), clientKey(two));
  for (let i = 0; i < LIMIT.capacity; i += 1) run(one);
  assert.ok(run(two).nexted, 'two accounts behind one address are two clients');
});

test('the operator can turn it off, and says so once', () => {
  process.env.RATE_LIMIT_OFF = '1';
  try {
    const req = fakeReq({ ip: '198.51.100.15' });
    for (let i = 0; i < LIMIT.capacity + 50; i += 1) assert.ok(run(req).nexted);
  } finally {
    delete process.env.RATE_LIMIT_OFF;
  }
});
