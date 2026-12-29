'use strict';
/*
 * A country a provider states survives a night when no row names it.
 *
 * On 25 December the export refused the nightly because country-courses.json would hold 132 keys
 * against a floor of 133: Uruguay was carried by one course whose row names "Latin America &
 * Caribbean" while its provider record states Uruguay, and on the shipping tree the country had only
 * reached the row through a duplicate the fold merged. The fetch produced no duplicate that night, so
 * the key left with it.
 *
 * The rule these tests hold: the provider join supplies a country no row names, and a key is only
 * added when it would list a course - a country with nothing behind it is a filter option that yields
 * an empty list.
 */
const test = require('node:test');
const assert = require('node:assert');

const { countryCoursesFrom } = require('../../backend/lib/dataset-files');

const PROVIDERS = new Map([['Universidad ORT Uruguay', 'Uruguay'], ['Somewhere Ltd', 'Iceland']]);

test('a country no row names is listed under the country its provider states', () => {
  const rows = [{ region: 'Latin America & Caribbean', provider: 'Universidad ORT Uruguay' }];
  const built = countryCoursesFrom(rows, PROVIDERS);
  assert.deepStrictEqual(built, { Uruguay: 1 });
});

test('a country a row already names is not counted twice', () => {
  const rows = [
    { region: 'Uruguay', provider: 'Universidad ORT Uruguay' },
    { region: 'Latin America & Caribbean', provider: 'Universidad ORT Uruguay' },
  ];
  const built = countryCoursesFrom(rows, PROVIDERS);
  assert.deepStrictEqual(built, { Uruguay: 1 }, 'the row that names the country is the one that counts');
});

test('a country with nothing behind it is never added', () => {
  const built = countryCoursesFrom([{ region: 'Europe', provider: 'Nobody' }], PROVIDERS);
  assert.deepStrictEqual(built, {}, 'Iceland is stated by a provider with no rows, so it lists nothing and is not a key');
});

test('without a provider join the file is exactly what the rows say', () => {
  const rows = [{ region: 'Uruguay', provider: 'Universidad ORT Uruguay' }, { region: 'Europe', provider: 'Somewhere Ltd' }];
  assert.deepStrictEqual(countryCoursesFrom(rows), { Uruguay: 1 });
});
