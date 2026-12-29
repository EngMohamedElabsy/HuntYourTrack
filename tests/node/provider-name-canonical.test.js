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
const { providerNameIndex, canonicalProviderName, applyProviderNames, owedProviderRow, uniqueSlug, duplicateProviderSlugs } = require('../../scripts/ingestion/lib/provider-names');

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

test('an owed provider is given a type the seed can represent', () => {
  /* The seed's vocabulary is closed and maps anything outside it - including '' - to 'other'
     (backend/seed/seed.js:122). A row written with '' came back from the export as 'other' and the two
     copies of providers.json disagreed, which the export refused on run 55. */
  const row = owedProviderRow('Some New Provider');
  const seed = fs.readFileSync(path.join(__dirname, '..', '..', 'backend', 'seed', 'seed.js'), 'utf-8');
  const vocabulary = (seed.match(/const PROVIDER_TYPES = new Set\(\[([^\]]*)\]\)/) || [])[1] || '';
  const words = [...vocabulary.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.ok(words.includes(row.type), `the seed's vocabulary (${words.join(', ')}) must hold the type this row carries (${JSON.stringify(row.type)})`);
  assert.notStrictEqual(row.type, '', 'an empty type is not in the seed\'s vocabulary, so it comes back as other and the copies disagree');
});

test('the row it creates is in the shape of the file the seed reads, and not the other provider file', () => {
  const row = owedProviderRow('Taipei Medical University');
  const seedFile = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'database', 'registry', 'providers.json'), 'utf-8'));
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

test('two institutions whose names agree for the first 48 characters get two ids', () => {
  /* The 16 December run: the fetch created a row for "International Institute of Information
   * Technology, Hyderabad" and one for "International Institute of Information Technology
   * Bangalore". Both names slug to the same 48 characters, so the provider list carried one id
   * twice, and the seed refused the whole registry - three steps after the fetch that wrote it,
   * with the export, the derived rebuild and the commit all skipped. Two institutions are two
   * providers, and the second keeps a slug of its own. */
  const index = providerNameIndex([{ name: 'Nvidia' }]);
  const { created } = applyProviderNames([
    { id: 'c20', provider: 'International Institute of Information Technology, Hyderabad' },
    { id: 'c21', provider: 'International Institute of Information Technology Bangalore' },
  ], index);
  assert.strictEqual(created.length, 2, 'two names the list did not hold are two rows');
  const slugs = created.map((row) => row.slug);
  assert.deepStrictEqual(slugs, [
    'international-institute-of-information-technolog',
    'international-institute-of-information-technology-bangalore',
  ]);
  assert.strictEqual(new Set(slugs).size, 2, 'two providers may not share the id the seed keys on');
});

test('a slug that is still taken after the whole name gets a number', () => {
  const taken = new Set(['acme-labs', 'acme-labs-inc']);
  assert.strictEqual(uniqueSlug('Acme Labs, Inc', taken), 'acme-labs-inc-2');
  assert.strictEqual(uniqueSlug('Acme Labs', taken), 'acme-labs-2', 'the whole name is the base here, so the number follows');
  assert.strictEqual(uniqueSlug('Brand New Provider', taken), 'brand-new-provider', 'a free slug is left alone');
});

test('a provider list with two rows sharing one id is named, not written', () => {
  const slug = 'international-institute-of-information-technolog';
  const pairs = duplicateProviderSlugs([
    { name: 'International Institute of Information Technology, Hyderabad', slug },
    { name: 'International Institute of Information Technology Bangalore', slug },
    { name: 'Nvidia', slug: 'nvidia' },
    { name: 'Nvidia', slug: 'nvidia' },
  ]);
  assert.strictEqual(pairs.length, 1, 'the same name twice is one provider listed twice, not a collision');
  assert.deepStrictEqual(pairs[0], {
    slug,
    first: 'International Institute of Information Technology, Hyderabad',
    second: 'International Institute of Information Technology Bangalore',
  });
  assert.deepStrictEqual(duplicateProviderSlugs([{ name: 'A', slug: 'a' }, { name: 'B', slug: 'b' }]), []);
});
