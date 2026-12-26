'use strict';
/**
 * A follow is stored under the thing the caller named, or it is refused.
 *
 * The defect this holds: POST /follows with { entityType: 'company', name: 'Vodafone Egypt' }
 * answered 201 and stored a row labelled "provider" with track_slug "provider". Two causes, one
 * shape - a write that succeeds and stores the wrong thing:
 *
 *   followTargetId did not read `name`, so a body that named the company in the only field a real
 *   client sends had no identity at all;
 *   slugify('') answers the word 'provider' (backend/lib/shapes.js), so the route's
 *   `if (!slug) refuse` never fired and the fallback became the row's name.
 *
 * A caller cannot tell a wrong row from a right one when both answer 201, which is why the refusal
 * matters as much as the label.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { followTargetId, companyFollowIdentity } = require('../../backend/lib/follows');

process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-follows-identity-${process.pid}.json`);
process.env.SEED_DEMO_ADMIN = 'true';
process.env.LITE_ADMIN_PASSWORD = 'HuntYourTrack2026!';

const { createApp } = require('../../backend/app');

let server;
let base;
let token;

const call = async (method, pathname, body) => {
  const res = await fetch(base + pathname, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
};

test.before(async () => {
  const app = createApp({ mode: 'lite' });
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
  const email = `follows-${Date.now()}@example.com`;
  const registered = await fetch(`${base}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'HuntYourTrack2026!', name: 'Follows Student', role: 'student' }),
  });
  const registeredBody = await registered.json().catch(() => null);
  if (registeredBody && registeredBody.token) { token = registeredBody.token; return; }
  const signedIn = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'HuntYourTrack2026!' }),
  });
  token = (await signedIn.json()).token;
});

test.after(() => {
  if (server) server.close();
  try { fs.unlinkSync(process.env.LITE_STATE_FILE); } catch (err) { /* the file may never exist */ }
});

test('a company is named by `name`, and the label is the name the caller gave', () => {
  assert.strictEqual(followTargetId({ entityType: 'company', name: 'Vodafone Egypt' }), 'Vodafone Egypt');
  const identity = companyFollowIdentity({ entityType: 'company', name: 'Vodafone Egypt' });
  assert.deepStrictEqual(identity, { name: 'Vodafone Egypt', slug: 'vodafone-egypt' });
});

test('a company with no identity has none, rather than the word "provider"', () => {
  assert.strictEqual(companyFollowIdentity({ entityType: 'company' }), null);
  assert.strictEqual(companyFollowIdentity({ entityType: 'company', name: '   ' }), null);
  /* a name with nothing usable in it slugifies to the fallback word too; that is not a company */
  assert.strictEqual(companyFollowIdentity({ entityType: 'company', name: '***' }), null);
  /* a company actually called Provider keeps its name */
  assert.deepStrictEqual(companyFollowIdentity({ entityType: 'company', name: 'Provider' }),
    { name: 'Provider', slug: 'provider' });
});

test('POST /follows stores the company name it was given', async () => {
  const created = await call('POST', '/follows', { entityType: 'company', name: 'Vodafone Egypt' });
  assert.strictEqual(created.status, 201, JSON.stringify(created.body));
  const stored = created.body.follow;
  assert.strictEqual(stored.targetType, 'company');
  assert.strictEqual(stored.targetId, 'Vodafone Egypt',
    'the row carries the name the caller sent, not a fallback label');
  const listed = await call('GET', '/follows');
  assert.strictEqual(listed.status, 200);
  const rows = (listed.body.follows || []).filter((f) => f.targetType === 'company');
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].targetId, 'Vodafone Egypt');
});

test('POST /follows refuses a company with no identity, and stores nothing', async () => {
  const before = await call('GET', '/follows');
  const refused = await call('POST', '/follows', { entityType: 'company' });
  assert.strictEqual(refused.status, 400, JSON.stringify(refused.body));
  assert.match(String(refused.body.error || ''), /needs the company it follows/);
  assert.match(String(refused.body.error || ''), /name/);
  assert.match(String(refused.body.error || ''), /Nothing was stored/);
  const after = await call('GET', '/follows');
  assert.strictEqual((after.body.follows || []).length, (before.body.follows || []).length,
    'a refused follow must not add a row');
  assert.ok(!(after.body.follows || []).some((f) => String(f.targetId) === 'provider'),
    'no row may be stored under the fallback label');
});

test('a provider is followed by the name the catalogue spells it with, and an unknown one is refused honestly', async () => {
  /* the name a person reads on the card */
  const providers = await call('GET', '/providers?limit=1');
  assert.strictEqual(providers.status, 200);
  const one = (providers.body.providers || [])[0];
  assert.ok(one && one.name, 'the catalogue has a provider to follow');

  const followed = await call('POST', '/follows', { entityType: 'provider', name: one.name });
  assert.strictEqual(followed.status, 201, JSON.stringify(followed.body));
  assert.strictEqual(followed.body.follow.targetType, 'provider');

  const unknown = await call('POST', '/follows', { entityType: 'provider', name: 'No Such Provider Ltd' });
  assert.strictEqual(unknown.status, 404, JSON.stringify(unknown.body));
  /* the sentence names the fields this branch reads, and the branch reads all of them */
  assert.match(String(unknown.body.error || ''), /providerId, providerSlug or name/);
});
