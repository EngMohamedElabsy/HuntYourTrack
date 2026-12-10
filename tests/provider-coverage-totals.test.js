'use strict';
/*
 * provider-coverage.json's two totals describe the provider directory as it stands, not the
 * coverage map: the map still carries the names the identity merge absorbed, and counting those is
 * how the document came to say 246 and 904 while the seeded table held 236 and 892.
 */
const test = require('node:test');
const assert = require('node:assert');
const { coverageTotals } = require('../scripts/admin/build-provider-connectors.js');

test('the totals count the directory, not the coverage map', () => {
  const rows = [{ provider_slug: 'a' }, { provider_slug: 'b' }, { provider_slug: 'c' }, { provider_slug: 'd' }];
  const map = {
    a: { source: 'platform-partner' },
    b: { source: 'provider-site' },
    c: { source: 'both' },
    d: { source: 'none' },
    absorbed: { source: 'provider-site' },
  };
  assert.deepStrictEqual(coverageTotals(rows, map), { via_platform_partner: 2, own_course_pages: 2 });
});

test('a row the catalogue labelled counts once, and never beside a verdict', () => {
  const rows = [
    { provider_slug: 'a', connector_type: 'platform-partner' }, // the verdict says so
    { provider_slug: 'b', connector_type: 'platform-partner' }, // the catalogue's platform column says so
    { provider_slug: 'c', connector_type: 'ats' }, // the catalogue agrees, but a board is the route
    { provider_slug: 'd', connector_type: 'unknown' },
  ];
  const map = { a: { source: 'platform-partner' }, b: { source: 'none' }, c: { source: 'none' }, d: { source: 'none' } };
  assert.deepStrictEqual(coverageTotals(rows, map), { via_platform_partner: 2, own_course_pages: 0 });
});

test('a provider with no coverage entry counts for neither total', () => {
  assert.deepStrictEqual(coverageTotals([{ provider_slug: 'unknown' }], {}), { via_platform_partner: 0, own_course_pages: 0 });
});
