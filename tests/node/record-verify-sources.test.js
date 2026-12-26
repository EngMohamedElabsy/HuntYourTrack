'use strict';
/**
 * A row is unsourced only when neither map knows its platform.
 *
 * The ingestion map names the platforms a collector pulls; the connector registry names the
 * providers the catalogue claims to cover. Before this test existed the verifier consulted only the
 * ingestion map, so a Coursera row - a platform the registry names with a platform-partner
 * connector - was reported as unsourced. That was a false number, and false in the direction that
 * makes the data look worse than it is.
 */
const test = require('node:test');
const assert = require('node:assert');
const { courseSourceMap, unreachableConnectors } = require('../../scripts/verify/records');

const REGISTRY = [
  { provider: 'Coursera', provider_slug: 'coursera', connector_type: 'platform-partner' },
  { provider: 'FutureLearn', provider_slug: 'futurelearn', connector_type: 'site-crawl' },
  { provider: 'Mystery U', provider_slug: 'mystery-u', connector_type: 'unknown' },
];

test('a platform only the connector registry names is sourced, not reported as unsourced', async () => {
  const map = await courseSourceMap({ registry: REGISTRY });
  assert.strictEqual(map.get('Coursera'), 'coursera', 'the registry names Coursera, so a Coursera row is sourced');
  assert.strictEqual(map.get('FutureLearn'), 'futurelearn');
});

test('a platform the ingestion map names keeps the ingestion map\'s answer', async () => {
  const map = await courseSourceMap({ registry: REGISTRY });
  assert.ok(map.get('MIT OpenCourseWare'), 'the ingestion map names MIT OpenCourseWare and must still win');
});

test('a platform neither map names is still unsourced', async () => {
  const map = await courseSourceMap({ registry: REGISTRY });
  assert.strictEqual(map.get('Some Small Platform'), undefined);
});

test('a connector that records no way to reach it is named as such', async () => {
  assert.deepStrictEqual(unreachableConnectors(REGISTRY), ['Mystery U']);
});
