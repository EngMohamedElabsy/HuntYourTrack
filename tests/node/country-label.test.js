'use strict';
/*
 * country-courses.json is counted from courses.region, and the catalogue's region field carries
 * countries, regions of the world, and the harvest's "Other / not recorded" label. 911 courses sat
 * under that label and the page offered it as a country. The predicate that decides what is a
 * country is tested here on its own, because the bug was a missing filter, not a wrong count.
 */
const test = require('node:test');
const assert = require('node:assert');

const fs = require('node:fs');
const path = require('node:path');
const { isCountryLabel, isWorldRegion } = require('../../backend/lib/dataset-files');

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

test('a region of the world is not a country, and it is named as the region it is', () => {
  /* The rail on the landing page says COURSES BY COUNTRY and sorts this file's keys. Nine of those
     keys were regions of the world, so the third row on the first screen read "North America 809"
     above the Netherlands. Each region's count equals the number of catalogue rows carrying that
     exact label - it is not the sum of the countries inside it (the United States alone is 3,843),
     so these are rows that name no country, not aggregates that double-counted. */
  const REGIONS = ['North America', 'Europe', 'East Asia', 'Oceania', 'South Asia', 'Southeast Asia',
    'Latin America & Caribbean', 'Middle East & North Africa', 'Sub-Saharan Africa', 'Central Asia'];
  for (const region of REGIONS) {
    assert.strictEqual(isWorldRegion(region), true, region);
    assert.strictEqual(isWorldRegion('  ' + region.toUpperCase() + '  '), true, region + ' in any case');
    assert.strictEqual(isCountryLabel(region), false, region + ' is not a country a visitor can choose');
  }
  for (const country of ['Egypt', 'United States', 'Netherlands', 'Turkey']) {
    assert.strictEqual(isWorldRegion(country), false, country);
    assert.strictEqual(isCountryLabel(country), true, country);
  }
});

test('the shipped country file holds countries only, and the regions moved to their own file', () => {
  const read = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'data', name), 'utf8'));
  const countries = read('country-courses.json');
  const regions = read('region-courses.json');
  const catalogue = read('courses-catalog.json');
  const regionKeys = Object.keys(regions);
  /* Ten, not nine: 'Central Asia' sat in the country file until 23 December 2026, when it was named
     as the region it is. The count is written here so a vocabulary change is a visible edit rather
     than a silent one. */
  assert.strictEqual(regionKeys.length, 10, 'the ten regions are in their own file');
  for (const key of regionKeys) {
    assert.ok(isWorldRegion(key), key + ' is a region');
    assert.ok(!(key in countries), 'and it is not also a key of the country file');
  }
  for (const key of Object.keys(countries)) {
    assert.ok(isCountryLabel(key), key + ' is a country');
  }
  // every row is in exactly one of the two buckets, so nothing was lost and nothing counted twice
  const tagged = catalogue.filter((row) => {
    const label = String(row.region == null ? '' : row.region).trim();
    return label && !/^(global|other|not recorded|other \/ not recorded)$/i.test(label);
  }).length;
  const sum = (doc) => Object.values(doc).reduce((total, n) => total + n, 0);
  assert.strictEqual(sum(countries) + sum(regions), tagged,
    'the country file plus the region file is every catalogue row that names a place: ' + sum(countries) + ' + ' + sum(regions) + ' vs ' + tagged);
});
