'use strict';
/**
 * One follow vocabulary in both data layers, and the retired legacy writes.
 *
 * The follow button sends targetType and entityType in the same body, so a route may read either
 * name. What it may not do is accept `employer` in one layer and refuse it in the other. These
 * assertions are the shared rule both routes call (backend/lib/follows.js).
 */
const test = require('node:test');
const assert = require('node:assert');

const { FOLLOW_TYPES, normalizeFollowType, followTargetId, isFollowType } = require('../../backend/lib/follows');
const { registryRoutes } = require('../../backend/routes/registry.routes');

test('employer and company are the same target', () => {
  assert.strictEqual(normalizeFollowType({ targetType: 'employer' }), 'company');
  assert.strictEqual(normalizeFollowType({ entityType: 'company' }), 'company');
  assert.strictEqual(normalizeFollowType({ type: 'employer' }), 'company');
  /* The button sends targetType (what the reader clicked) and entityType (the API's name for it).
     When both are present the one the caller clicked decides. */
  assert.strictEqual(normalizeFollowType({ targetType: 'track', entityType: 'company' }), 'track');
});

test('the accepted values are the same in both layers', () => {
  assert.deepStrictEqual(FOLLOW_TYPES, ['provider', 'company', 'track', 'person']);
  ['provider', 'company', 'track', 'employer', 'person'].forEach((t) => {
    assert.ok(isFollowType(normalizeFollowType({ targetType: t })), `${t} must normalize to an accepted value`);
  });
  assert.ok(!isFollowType(normalizeFollowType({ targetType: 'moderator' })));
});

test('a body that names no type follows a provider, as the first version did', () => {
  assert.strictEqual(normalizeFollowType({}), 'provider');
  assert.strictEqual(normalizeFollowType(), 'provider');
});

test('the target is read from whichever name the caller used', () => {
  assert.strictEqual(followTargetId({ targetId: 'A' }), 'A');
  assert.strictEqual(followTargetId({ id: 'B' }), 'B');
  assert.strictEqual(followTargetId({ target: 'C' }), 'C');
  assert.strictEqual(followTargetId({ providerName: 'D' }), 'D');
  assert.strictEqual(followTargetId({ trackSlug: 'E' }), 'E');
  assert.strictEqual(followTargetId({}), '');
});

test('the legacy registry no longer answers the writes the API owns', () => {
  const res = () => ({
    writeHead() { return this; },
    end(chunk) { this.body = chunk; return this; },
  });
  const retired = [
    ['PATCH', '/api/v1/providers/1/status'],
    ['DELETE', '/api/v1/providers/1'],
    ['POST', '/api/v1/reports'],
    ['PATCH', '/api/v1/reports/rep-1'],
    ['POST', '/api/v1/messages'],
    ['GET', '/api/v1/follows'],
    ['POST', '/api/v1/follows'],
    ['GET', '/api/v1/notifications'],
    ['POST', '/api/v1/notifications/read-all'],
    ['POST', '/api/v1/admin/sync'],
  ];
  retired.forEach(([method, pathname]) => {
    const out = res();
    assert.strictEqual(registryRoutes({ method, headers: {} }, out, pathname, {}, '{}'), false, `${method} ${pathname} must not be answered here`);
    assert.strictEqual(out.body, undefined, `${method} ${pathname} must not answer at all`);
  });
  assert.strictEqual(registryRoutes({ method: 'GET' }, res(), '/api/v1/providers', {}, ''), true);
});
