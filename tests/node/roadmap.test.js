'use strict';
/**
 * Saved-roadmap endpoint: one roadmap per account per track.
 *
 *   GET  /api/v1/roadmap?track=<track>   -> { success, roadmap }   null when nothing is stored
 *   PUT  /api/v1/roadmap  { track, roadmap }  -> { success }
 *
 * Runs in lite mode so it needs no database. The full-mode route answers the same
 * shapes from the user_roadmaps table (migration 007).
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-roadmap-test-${process.pid}.json`);

const { createApp } = require('../../backend/app');

let server;
let base;
const tokens = {};

test.before(async () => {
  const app = createApp({ mode: 'lite' });
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  try { fs.unlinkSync(process.env.LITE_STATE_FILE); } catch (err) { /* nothing to clean */ }
});

async function call(pathname, options = {}) {
  const res = await fetch(base + pathname, options);
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch (err) { body = text; }
  return { status: res.status, body };
}

function auth(token) {
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
}

async function register(email) {
  const { status, body } = await call('/api/v1/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'Roadmap-Test-2026!', name: 'Roadmap Tester' }),
  });
  assert.equal(status, 201, `register ${email}: ${JSON.stringify(body)}`);
  tokens[email] = body.token;
  return body.token;
}

test('an unauthenticated GET is 401', async () => {
  const { status, body } = await call('/api/v1/roadmap?track=web');
  assert.equal(status, 401);
  assert.match(String(body.message || body.error), /authentication/i);
});

test('GET returns null rather than 404 when nothing is stored', async () => {
  const token = await register(`roadmap-a-${Date.now()}@huntyourtrack.local`);
  const { status, body } = await call('/api/v1/roadmap?track=web', { headers: auth(token) });
  assert.equal(status, 200);
  assert.equal(body.success, true);
  assert.strictEqual(body.roadmap, null);
});

test('PUT then GET returns exactly what was put', async () => {
  const email = `roadmap-b-${Date.now()}@huntyourtrack.local`;
  const token = await register(email);
  const roadmap = {
    track: 'web',
    nodes: [
      { id: 'n1', label: 'HTML and CSS', x: 40, y: 60, courseId: 'course-web-01' },
      { id: 'n2', label: 'JavaScript', x: 140, y: 60, courseId: null },
    ],
    edges: [{ from: 'n1', to: 'n2' }],
  };
  const put = await call('/api/v1/roadmap', {
    method: 'PUT',
    headers: auth(token),
    body: JSON.stringify({ track: 'web', roadmap }),
  });
  assert.equal(put.status, 200);
  assert.equal(put.body.success, true);

  const got = await call('/api/v1/roadmap?track=web', { headers: auth(token) });
  assert.equal(got.status, 200);
  assert.deepEqual(got.body.roadmap, roadmap);
});

test('a second PUT replaces the stored roadmap', async () => {
  const token = await register(`roadmap-c-${Date.now()}@huntyourtrack.local`);
  const first = { track: 'data-ai', nodes: [{ id: 'a', label: 'Python' }], edges: [] };
  const second = { track: 'data-ai', nodes: [{ id: 'b', label: 'Pandas' }, { id: 'c', label: 'SQL' }], edges: [{ from: 'b', to: 'c' }] };

  await call('/api/v1/roadmap', { method: 'PUT', headers: auth(token), body: JSON.stringify({ track: 'data-ai', roadmap: first }) });
  await call('/api/v1/roadmap', { method: 'PUT', headers: auth(token), body: JSON.stringify({ track: 'data-ai', roadmap: second }) });

  const got = await call('/api/v1/roadmap?track=data-ai', { headers: auth(token) });
  assert.deepEqual(got.body.roadmap, second);
  assert.equal(got.body.roadmap.nodes.length, 2);
});

test('two accounts cannot see each other\'s roadmap', async () => {
  const stamp = Date.now();
  const alice = await register(`roadmap-alice-${stamp}@huntyourtrack.local`);
  const bob = await register(`roadmap-bob-${stamp}@huntyourtrack.local`);
  const alicePlan = { track: 'cybersecurity', nodes: [{ id: 'x', label: 'Networking' }], edges: [] };
  const bobPlan = { track: 'cybersecurity', nodes: [{ id: 'y', label: 'Linux' }], edges: [] };

  await call('/api/v1/roadmap', { method: 'PUT', headers: auth(alice), body: JSON.stringify({ track: 'cybersecurity', roadmap: alicePlan }) });
  await call('/api/v1/roadmap', { method: 'PUT', headers: auth(bob), body: JSON.stringify({ track: 'cybersecurity', roadmap: bobPlan }) });

  const aliceGot = await call('/api/v1/roadmap?track=cybersecurity', { headers: auth(alice) });
  const bobGot = await call('/api/v1/roadmap?track=cybersecurity', { headers: auth(bob) });
  assert.deepEqual(aliceGot.body.roadmap, alicePlan);
  assert.deepEqual(bobGot.body.roadmap, bobPlan);
  assert.notDeepEqual(aliceGot.body.roadmap, bobGot.body.roadmap);
});

test('one account keeps a separate roadmap per track', async () => {
  const token = await register(`roadmap-d-${Date.now()}@huntyourtrack.local`);
  const web = { track: 'web', nodes: [{ id: 'w', label: 'CSS' }], edges: [] };
  const ai = { track: 'data-ai', nodes: [{ id: 'a', label: 'NumPy' }], edges: [] };
  await call('/api/v1/roadmap', { method: 'PUT', headers: auth(token), body: JSON.stringify({ track: 'web', roadmap: web }) });
  await call('/api/v1/roadmap', { method: 'PUT', headers: auth(token), body: JSON.stringify({ track: 'data-ai', roadmap: ai }) });

  const webGot = await call('/api/v1/roadmap?track=web', { headers: auth(token) });
  const aiGot = await call('/api/v1/roadmap?track=data-ai', { headers: auth(token) });
  assert.deepEqual(webGot.body.roadmap, web);
  assert.deepEqual(aiGot.body.roadmap, ai);
});

test('a non-JSON PUT is refused, and a blank track reads the plan that has no track yet', async () => {
  const token = await register(`roadmap-e-${Date.now()}@huntyourtrack.local`);
  const plain = await call('/api/v1/roadmap', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'text/plain' },
    body: 'track=web',
  });
  assert.equal(plain.status, 415);

  /* ?track= is the plan with no track yet, not a missing requirement. A student who starts a plan
     before choosing a track has a plan, it is stored under the empty track, and the read answers it
     like any other - an account with nothing there gets an empty plan, not a refusal. */
  const noTrack = await call('/api/v1/roadmap?track=', { headers: auth(token) });
  assert.equal(noTrack.status, 200, JSON.stringify(noTrack.body));
  assert.equal(noTrack.body.track, '');
  assert.equal(noTrack.body.roadmap, null);
});

test('a payload over the cap is refused', async () => {
  const token = await register(`roadmap-f-${Date.now()}@huntyourtrack.local`);
  const big = { nodes: Array.from({ length: 3000 }, (_, i) => ({ id: `n${i}`, label: 'x'.repeat(40) })) };
  const { status, body } = await call('/api/v1/roadmap', {
    method: 'PUT',
    headers: auth(token),
    body: JSON.stringify({ track: 'web', roadmap: big }),
  });
  assert.equal(status, 413);
  assert.match(String(body.message), /64 KB/);
});

/* A request that is too deep is a bad request, not a crash.
 *
 * The route measured the payload with JSON.stringify, which recurses, so a plan nested a few
 * thousand levels deep threw RangeError inside the measurement and answered 500 "Maximum call
 * stack size exceeded". The limit is eight: a real plan is three containers deep (the plan, a
 * collection, an entry) and eight leaves room for a field to be added inside an entry.
 */
test('a plan nested past the limit is refused in a sentence, and the limit itself is accepted', async () => {
  const token = await register(`depth-${Date.now()}@example.com`);
  /* built as text: JSON.stringify on the client runs out of stack before the server sees it */
  const bodyAt = (n) => '{"track":"web","roadmap":{"ids":["x"],"deep":'
    + '{"a":'.repeat(n) + '{"leaf":true}' + '}'.repeat(n) + '}}';

  // 2 + 6 = 8 levels: the limit, and still a storable plan
  const atLimit = await call('/api/v1/roadmap', { method: 'PUT', headers: auth(token), body: bodyAt(6) });
  assert.equal(atLimit.status, 200, JSON.stringify(atLimit.body));

  // 2 + 7 = 9 levels: one past it
  const past = await call('/api/v1/roadmap', { method: 'PUT', headers: auth(token), body: bodyAt(7) });
  assert.equal(past.status, 400, JSON.stringify(past.body));
  assert.match(String(past.body.message), /nested 9 levels deep/);
  assert.match(String(past.body.message), /at most 8/);

  // and the depth that used to crash the request now gets the same 400
  const crash = await call('/api/v1/roadmap', { method: 'PUT', headers: auth(token), body: bodyAt(4998) });
  assert.equal(crash.status, 400, JSON.stringify(crash.body));
  assert.match(String(crash.body.message), /is not a plan/);
});

test('GET without a track names the account\'s newest plan, and says empty when there is none', async () => {
  const token = await register(`latest-${Date.now()}@example.com`);

  /* nothing saved at all is its own answer, not an empty plan */
  const none = await call('/api/v1/roadmap', { headers: auth(token) });
  assert.equal(none.status, 200, JSON.stringify(none.body));
  assert.equal(none.body.empty, true);
  assert.strictEqual(none.body.track, null);
  assert.strictEqual(none.body.roadmap, null);

  /* two tracks, written with a gap, so only an ORDER BY can return the second one */
  const older = { ids: ['a'], updatedAt: 1 };
  const newer = { ids: ['b', 'c'], updatedAt: 2 };
  await call('/api/v1/roadmap', { method: 'PUT', headers: auth(token), body: JSON.stringify({ track: 'web', roadmap: older }) });
  /* a full second: updated_at has no fractional seconds, so this gap is what makes the clock the
     thing that decides, rather than the tie-break */
  await new Promise((r) => setTimeout(r, 1100));
  await call('/api/v1/roadmap', { method: 'PUT', headers: auth(token), body: JSON.stringify({ track: 'cybersecurity', roadmap: newer }) });

  const latest = await call('/api/v1/roadmap', { headers: auth(token) });
  assert.equal(latest.status, 200, JSON.stringify(latest.body));
  assert.equal(latest.body.empty, false);
  assert.equal(latest.body.track, 'cybersecurity');
  assert.deepEqual(latest.body.roadmap.ids, ['b', 'c']);

  /* asking about one track is unchanged, and ?track= asks about the plan that has no track yet:
     a blank track is a state, not a missing requirement, so it answers with that plan (here: none) */
  const web = await call('/api/v1/roadmap?track=web', { headers: auth(token) });
  assert.deepEqual(web.body.roadmap.ids, ['a']);
  const blank = await call('/api/v1/roadmap?track=', { headers: auth(token) });
  assert.equal(blank.status, 200, JSON.stringify(blank.body));
  assert.equal(blank.body.track, '');
});
