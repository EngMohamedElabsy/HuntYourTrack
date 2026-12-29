'use strict';
/*
 * A name can be known to the join and absent from the file the seed reads.
 *
 * On 17 December the nightly dispatch reached step 30 and the guard refused it: "Harvard Business
 * School Online" and "Proko" resolve to no provider in frontend/data/providers.json. Both names are
 * in the curated provider registry (database/registry/providers/providers.json, 1,079 rows), and
 * neither is in database/registry/providers.json (5,365 rows), the file the seed fills the provider
 * table from. The writer looked both up in an index built from all three files, found them known,
 * and created nothing - so the catalogue shipped two providers the site cannot resolve, and the
 * guard was right.
 *
 * The rule that follows: a name the seed's own file does not hold gets a row, whatever the curated
 * registry says about it. The curated registry keeps one job, which is spelling.
 */
const test = require('node:test');
const assert = require('node:assert');
const { providerNameIndex, providerHeldNames, applyProviderNames } = require('../../scripts/ingestion/lib/provider-names');

const CURATED = [
  { name: 'Proko', url: 'https://www.proko.com/' },
  { name: 'Harvard Business School Online', url: 'https://online.hbs.edu/' },
  { name: 'Nvidia', url: 'https://www.nvidia.com/' },
];
const SEED = [{ name: 'Nvidia', slug: 'nvidia', website: 'https://www.nvidia.com/' }];

const INDEX = providerNameIndex(CURATED.concat(SEED));
const HELD = providerHeldNames(SEED);

test('a name only the curated registry holds is owed a row, because the seed has never seen it', () => {
  const { rows, created } = applyProviderNames([
    { id: 'c1', provider: 'Proko', title: 'Figure Drawing' },
    { id: 'c2', provider: 'Harvard Business School Online', title: 'Business Analytics' },
  ], INDEX, HELD);
  assert.deepStrictEqual(created.map((row) => row.name).sort(), ['Harvard Business School Online', 'Proko']);
  assert.deepStrictEqual(rows.map((row) => row.provider), ['Proko', 'Harvard Business School Online']);
  for (const row of created) {
    assert.strictEqual(row.website, '', 'the website is owed, not guessed');
    assert.ok(row.slug, 'the row carries a slug the seed can key on');
  }
});

test('a name the seed file holds creates nothing, and is still written in the list spelling', () => {
  const { rows, created } = applyProviderNames([{ id: 'c1', provider: 'NVIDIA', title: 'Deep Learning' }], INDEX, HELD);
  assert.deepStrictEqual(created, []);
  assert.strictEqual(rows[0].provider, 'Nvidia');
});

test('a slug the seed already holds is not a second provider, whatever the punctuation', () => {
  const index = providerNameIndex([{ name: 'University of California, San Diego' }, { name: 'University of California San Diego' }]);
  const held = providerHeldNames([{ name: 'University of California, San Diego' }]);
  const { created } = applyProviderNames([{ id: 'c1', provider: 'University of California San Diego' }], index, held);
  assert.deepStrictEqual(created, []);
});

test('without the held set the index still decides, which is what every caller did before this', () => {
  const { created } = applyProviderNames([{ id: 'c1', provider: 'Proko' }], INDEX);
  assert.deepStrictEqual(created, []);
});

test('the same name twice in one run is one owed row', () => {
  const { created } = applyProviderNames([
    { id: 'c1', provider: 'Proko' },
    { id: 'c2', provider: 'proko' },
  ], INDEX, HELD);
  assert.strictEqual(created.length, 1);
});

test('two institutions that agree for their first 48 characters are two providers, not one', () => {
  /* The 20 December run refused at the counts guard on "International Institute of Information
   * Technology Bangalore", which had no provider row: the truncated slug of the Hyderabad row had
   * been treated as identity, so the second of the pair was never created. A slug budget is not an
   * identity - the whole name is. */
  const { created, rows } = applyProviderNames([
    { id: 'c1', provider: 'International Institute of Information Technology, Hyderabad' },
    { id: 'c2', provider: 'International Institute of Information Technology Bangalore' },
  ], providerNameIndex([]), providerHeldNames([]));
  assert.strictEqual(created.length, 2);
  assert.deepStrictEqual(created.map((row) => row.name), [
    'International Institute of Information Technology, Hyderabad',
    'International Institute of Information Technology Bangalore',
  ]);
  const slugs = created.map((row) => row.slug);
  assert.strictEqual(new Set(slugs).size, 2, 'the two rows must not share a slug');
  assert.strictEqual(rows.length, 2);
});
