'use strict';
/*
 * A floor that names a count and not the key is a number a reader cannot act on.
 *
 * On 25 December the export refused the nightly with "country-courses.json: the database holds 132
 * row(s), below the floor of 133, and the merge report does not explain the difference". The fact was
 * one word away: Uruguay, carried by one row - coursera-SpWNUyTfEeWxbhIkPfddLQ, "¡A Programar! Una
 * introducción a la programación" - whose region came back from the provider as "Latin America &
 * Caribbean". These tests hold the sentence to naming the key and the row, the same rule the guard
 * that printed "23 row(s)" without the ids was fixed to.
 */
const test = require('node:test');
const assert = require('node:assert');

const { missingKeysNote } = require('../../scripts/lib/floor-message');

const ROWS = [
  { id: 'coursera-a', title: '¡A Programar! Una introducción a la programación', region: 'Uruguay' },
  { id: 'coursera-b', title: 'Something else', region: 'Argentina' },
];

test('a lost key is named, with the row that used to carry it', () => {
  const note = missingKeysNote({
    built: { Argentina: [] },
    current: { Argentina: [], Uruguay: [] },
    rows: ROWS,
  });
  assert.match(note, /missing key\(s\)/);
  assert.match(note, /"Uruguay"/);
  assert.match(note, /coursera-a/);
  assert.match(note, /¡A Programar!/);
});

test('a key nothing in the catalogue names any more says so, rather than naming no row', () => {
  const note = missingKeysNote({ built: {}, current: { Uruguay: [] }, rows: [] });
  assert.match(note, /"Uruguay" \(no row in the shipped catalogue names it any more\)/);
});

test('a file that lost nothing adds nothing to the sentence', () => {
  assert.strictEqual(missingKeysNote({ built: { Uruguay: [] }, current: { Uruguay: [] }, rows: ROWS }), '');
  assert.strictEqual(missingKeysNote({ built: null, current: { Uruguay: [] }, rows: ROWS }), '');
});

test('more carriers than fit are counted rather than truncated silently', () => {
  const rows = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, title: `t-${id}`, region: 'Uruguay' }));
  const note = missingKeysNote({ built: {}, current: { Uruguay: [] }, rows });
  assert.match(note, /and 2 more/);
});
