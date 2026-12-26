'use strict';
/*
 * The landing globe's provider pins are counted from the provider directory, not authored.
 *
 * The chip on the globe and the providers page both answer "how many providers are based here",
 * and they answered it from two files: the directory, and a pins file whose counts were a snapshot
 * taken when the directory held 5,227 providers. Hovering Egypt said 128 while the directory said
 * 158. This holds the pins to the directory, so the two surfaces cannot disagree again.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { build, norm } = require('../../scripts/build/earth-pins');

const ROOT = require('../paths').ROOT;
const shipped = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend', 'data', 'earth-pins.json'), 'utf-8'));
const directory = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend', 'data', 'providers.json'), 'utf-8'));

test('the shipped pins are what the provider directory counts', () => {
  assert.deepStrictEqual(shipped(), build(),
    'frontend/data/earth-pins.json is stale: run node scripts/build/earth-pins.js');
});

test('every country the directory names has a pin, except the ones that are not countries', () => {
  const pins = new Map(shipped().pins.map((pin) => [norm(pin.raw || pin.country), pin]));
  const missing = [];
  for (const provider of directory()) {
    const country = String((provider && provider.country) || '').trim();
    if (!country || /^(other|not recorded|other \/ not recorded|global)$/i.test(country)) continue;
    if (!pins.has(norm(country))) missing.push(country);
  }
  /* the pins file lists what it could not place, so a country with no pin has to be named there
     rather than dropped in silence */
  const unplaced = new Set((shipped().unmatched || []).map((entry) => norm(entry.raw)));
  const unexplained = missing.filter((country) => !unplaced.has(norm(country)));
  assert.deepStrictEqual(unexplained, [], 'these countries hold providers but have neither a pin nor an unmatched entry');
});

test('a pin count equals the number of providers the directory places there', () => {
  const counts = new Map();
  for (const provider of directory()) {
    const country = String((provider && provider.country) || '').trim();
    if (!country || /^(other|not recorded|other \/ not recorded|global)$/i.test(country)) continue;
    counts.set(norm(country), (counts.get(norm(country)) || 0) + 1);
  }
  for (const pin of shipped().pins) {
    const expected = counts.get(norm(pin.raw || pin.country));
    assert.strictEqual(pin.count, expected, `${pin.country}: the pin says ${pin.count}, the directory says ${expected}`);
  }
});
