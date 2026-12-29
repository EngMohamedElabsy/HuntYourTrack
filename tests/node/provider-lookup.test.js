'use strict';
/**
 * providerIdFrom decides which provider a save or follow names. It used to read providerId,
 * providerSlug and providerName and nothing else, so a caller posting the same `id` every other
 * item type uses got a 404 for a provider that exists. These tests hold the decision, with a fake
 * lookup standing in for the providers table: no database, no route, no server.
 */
const test = require('node:test');
const assert = require('node:assert');
const { providerLookup, providerIdFrom } = require('../../backend/lib/provider-lookup');

/* A providers table with one row, and a record of what was asked. */
function fakeTable(rows) {
  const asked = [];
  const find = async (key) => {
    asked.push(key);
    return rows.find((r) => r[key.column] === key.value) || null;
  };
  find.asked = asked;
  return find;
}

const TABLE = fakeTable([
  { id: 7, slug: 'coursera' },
  { id: 12, slug: 'massachusetts-institute-of-technology' }
]);

test('a provider slug alone resolves', async () => {
  assert.strictEqual(await providerIdFrom({ providerSlug: 'coursera' }, TABLE), 7);
});

test('a provider name alone resolves, through the same slug rule the table uses', async () => {
  assert.strictEqual(await providerIdFrom({ providerName: 'Massachusetts Institute of Technology' }, TABLE), 12);
});

test('a plain id now resolves as a slug, which is what every other item type posts', async () => {
  assert.strictEqual(await providerIdFrom({ id: 'coursera' }, TABLE), 7);
});

test('a numeric id is a row id, not a slug', async () => {
  assert.strictEqual(await providerIdFrom({ id: '12' }, TABLE), 12);
  assert.deepStrictEqual(TABLE.asked[TABLE.asked.length - 1], { column: 'id', value: 12 });
});

test('a body naming no provider resolves to nothing instead of guessing', async () => {
  assert.strictEqual(await providerIdFrom({}, TABLE), null);
  assert.strictEqual(await providerIdFrom({ itemType: 'provider' }, TABLE), null);
  assert.strictEqual(await providerIdFrom({ id: '   ' }, TABLE), null);
  assert.strictEqual(await providerIdFrom(null, TABLE), null);
});

test('a provider that is not in the table resolves to nothing', async () => {
  assert.strictEqual(await providerIdFrom({ id: 'no-such-provider' }, TABLE), null);
});

test('the named parameters are trusted before a plain id', async () => {
  const find = fakeTable([{ id: 7, slug: 'coursera' }, { id: 9, slug: 'other' }]);
  assert.strictEqual(await providerIdFrom({ providerSlug: 'other', id: 'coursera' }, find), 9);
});

test('the first candidate that resolves ends the search', async () => {
  const find = fakeTable([{ id: 7, slug: 'coursera' }]);
  assert.strictEqual(await providerIdFrom({ providerName: 'Coursera', id: 'coursera' }, find), 7);
  assert.deepStrictEqual(find.asked, [{ column: 'slug', value: 'coursera' }]);
});

test('a candidate that resolves to nothing falls through to the next one', async () => {
  const find = fakeTable([{ id: 7, slug: 'coursera' }]);
  assert.strictEqual(await providerIdFrom({ providerSlug: 'no-such-provider', id: 'coursera' }, find), 7);
  assert.deepStrictEqual(find.asked, [
    { column: 'slug', value: 'no-such-provider' },
    { column: 'slug', value: 'coursera' }
  ]);
});

test('providerLookup keeps only usable candidates', () => {
  assert.deepStrictEqual(providerLookup({ providerId: '', providerSlug: null, providerName: undefined, id: '' }), []);
  assert.deepStrictEqual(providerLookup({ providerId: '7', id: 'coursera' }), [
    { column: 'id', value: 7 },
    { column: 'slug', value: 'coursera' }
  ]);
});

test('providerIdFrom refuses to run without a lookup rather than inventing an answer', async () => {
  await assert.rejects(() => providerIdFrom({ id: 'coursera' }), /lookup function/);
});
