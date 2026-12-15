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
const fs = require('node:fs');
const path = require('node:path');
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
  assert.strictEqual(row.website, '', 'the website is owed, not invented');
  assert.strictEqual(row.websiteOwedTo, 'provider-registry');
  assert.strictEqual(row.country, '', 'a country guessed from the name is a fact nobody measured');
  assert.strictEqual(row.region, '');
  assert.strictEqual(row.logo_url, '');
  assert.strictEqual(row.site_reachable, false);
  assert.strictEqual(row.has_courses, true);
  assert.strictEqual(row.course_count, 0);
  assert.strictEqual(row.slug, 'taipei-medical-university');
});

test('a name that differs only in punctuation is the same provider, found by its slug', () => {
  // the nightly of 15 December created a row for "University of California San Diego" beside the
  // existing "University of California, San Diego": the names differ by a comma, so no name match saw
  // them as one, and both slug to the same id, which the seed refuses as a duplicate.
  const index = providerNameIndex([
    { name: 'University of California, San Diego', slug: 'university-of-california-san-diego', website: 'https://ucsd.edu' },
    { name: 'S. P. Jain Institute of Management and Research', slug: 's-p-jain-institute-of-management-and-research', website: 'http://www.spjimr.org' },
  ]);
  assert.strictEqual(canonicalProviderName('University of California San Diego', index), 'University of California, San Diego');
  assert.strictEqual(canonicalProviderName('S.P. Jain Institute of Management and Research', index), 'S. P. Jain Institute of Management and Research');
  const { rows, created } = applyProviderNames([
    { id: 'c9', provider: 'University of California San Diego' },
    { id: 'c10', provider: 'S.P. Jain Institute of Management and Research' },
  ], index);
  assert.deepStrictEqual(rows.map((row) => row.provider), ['University of California, San Diego', 'S. P. Jain Institute of Management and Research']);
  assert.deepStrictEqual(created, [], 'a punctuation variant must not create a second provider with the same slug');
});

test('a name written without its accents is the same provider, and the shipped name keeps them', () => {
  // no slug on these rows on purpose: with a slug already in the file the lookup would hit that key
  // and never exercise the fold, which is what has to work when a row carries only its name
  const index = providerNameIndex([
    { name: 'École Polytechnique' },
    { name: 'École Polytechnique Fédérale de Lausanne' },
  ]);
  assert.strictEqual(canonicalProviderName('Ecole Polytechnique', index), 'École Polytechnique');
  assert.strictEqual(canonicalProviderName('ECOLE POLYTECHNIQUE FEDERALE DE LAUSANNE', index), 'École Polytechnique Fédérale de Lausanne');
  const { rows, created } = applyProviderNames([{ id: 'c11', provider: 'Ecole Polytechnique' }], index);
  assert.deepStrictEqual(rows.map((row) => row.provider), ['École Polytechnique'], 'the written name keeps its accents');
  assert.deepStrictEqual(created, []);
});

test('the row it creates is in the shape of the file the seed reads, and not the other provider file', () => {
  const row = owedProviderRow('Taipei Medical University');
  const seedFile = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'database', 'registry', 'providers.json'), 'utf-8'));
  const seeded = seedFile[0];
  const required = ['name', 'slug', 'type', 'country', 'region', 'website', 'logo_url', 'has_courses', 'course_count', 'site_reachable'];
  for (const key of required) {
    assert.ok(Object.prototype.hasOwnProperty.call(seeded, key), `the seed's file carries ${key}`);
    assert.ok(Object.prototype.hasOwnProperty.call(row, key), `the row carries ${key}`);
  }
  assert.deepStrictEqual(Object.keys(row).sort(), [...required, 'websiteOwedTo'].sort());
  for (const key of ['id', 'rank', 'url', 'status', 'courseCount']) {
    assert.strictEqual(Object.prototype.hasOwnProperty.call(row, key), false, `the row must not carry ${key}`);
  }
});
