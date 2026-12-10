'use strict';
/*
 * country-courses.json is counted from courses.region, and the catalogue's region field carries
 * countries, regions of the world, and the harvest's "Other / not recorded" label. 911 courses sat
 * under that label and the page offered it as a country. The predicate that decides what is a
 * country is tested here on its own, because the bug was a missing filter, not a wrong count.
 */
const test = require('node:test');
const assert = require('node:assert');

const { isCountryLabel } = require('../backend/lib/dataset-files');

test('a country the catalogue names is a country', () => {
  for (const label of ['Turkey', 'United States', 'United Kingdom', 'Egypt', 'Côte d\'Ivoire']) {
    assert.strictEqual(isCountryLabel(label), true, label);
  }
});

test('the harvest\'s could-not-name-it label is not a country, in the form the catalogue writes it', () => {
  assert.strictEqual(isCountryLabel('Other / not recorded'), false);
  assert.strictEqual(isCountryLabel('  Other / Not Recorded  '), false);
  assert.strictEqual(isCountryLabel('Other'), false);
  assert.strictEqual(isCountryLabel('Not recorded'), false);
});

test('an empty region and the whole world are not countries', () => {
  assert.strictEqual(isCountryLabel(''), false);
  assert.strictEqual(isCountryLabel('   '), false);
  assert.strictEqual(isCountryLabel(null), false);
  assert.strictEqual(isCountryLabel(undefined), false);
  assert.strictEqual(isCountryLabel('Global'), false);
  assert.strictEqual(isCountryLabel('global'), false);
});
