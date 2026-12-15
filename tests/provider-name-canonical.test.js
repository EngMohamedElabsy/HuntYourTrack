'use strict';
/*
 * A course's provider is a join, and the join is by name. The nightly guard found three providers
 * spelled two ways in one night's harvest - "NVIDIA" beside "Nvidia", "École Polytechnique" beside
 * "École polytechnique" - and one name that resolved to no provider at all. Both faults are created
 * where the row is written, so they are corrected there, once, instead of being rediscovered by the
 * guard every night.
 */
const test = require('node:test');
const assert = require('node:assert');
const { providerNameIndex, canonicalProviderName, applyProviderNames, owedProviderRow } = require('../scripts/ingestion/lib/provider-names');

const INDEX = providerNameIndex([
  { name: 'Nvidia', url: 'https://www.nvidia.com/' },
  { name: 'École Polytechnique', url: 'https://www.polytechnique.edu/' },
  { name: 'École Polytechnique Fédérale de Lausanne', url: 'https://www.epfl.ch/' },
]);

test('a board spelling a provider in its own capitals is written in the registry spelling', () => {
  assert.strictEqual(canonicalProviderName('NVIDIA', INDEX), 'Nvidia');
  assert.strictEqual(canonicalProviderName('  nvidia  ', INDEX), 'Nvidia');
  assert.strictEqual(canonicalProviderName('École polytechnique', INDEX), 'École Polytechnique');
  assert.strictEqual(canonicalProviderName('École polytechnique fédérale de Lausanne', INDEX), 'École Polytechnique Fédérale de Lausanne');
});

test('a row written through the writer carries the registry spelling, and creates no provider', () => {
  const { rows, created } = applyProviderNames([
    { id: 'c1', provider: 'NVIDIA', title: 'Deep Learning' },
    { id: 'c2', provider: 'Nvidia', title: 'CUDA' },
  ], INDEX);
  assert.deepStrictEqual(rows.map((row) => row.provider), ['Nvidia', 'Nvidia']);
  assert.deepStrictEqual(created, [], 'both rows name a provider the list already holds');
});

test('a provider the list does not carry is created with no website, never a guessed one', () => {
  const { rows, created } = applyProviderNames([
    { id: 'c3', provider: 'Taipei Medical University', title: 'Global Health' },
  ], INDEX);
  assert.deepStrictEqual(rows.map((row) => row.provider), ['Taipei Medical University']);
  assert.strictEqual(created.length, 1);
  const row = created[0];
  assert.strictEqual(row.name, 'Taipei Medical University');
  assert.strictEqual(row.url, '', 'the website is owed, not invented');
  assert.strictEqual(row.website, undefined);
  assert.strictEqual(row.websiteOwedTo, 'provider-registry');
  assert.strictEqual(row.status, 'active');
});

test('the row it creates fits the registry the seed reads', () => {
  // the registry holds 1079 rows, so the row it creates takes the next rank
  const row = owedProviderRow('Taipei Medical University', 1080);
  assert.deepStrictEqual(Object.keys(row).sort(), ['courseCount', 'id', 'name', 'rank', 'status', 'url', 'websiteOwedTo']);
  assert.strictEqual(row.id, 'prov-1080-taipei-medical-university');
  assert.strictEqual(row.rank, 1080);
  assert.strictEqual(row.courseCount, 0);
});
