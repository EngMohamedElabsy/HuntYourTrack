'use strict';
/*
 * The Arabic catalogue is merged into, never rewritten.
 *
 * frontend/data/courses-arabic.json is a curated list: a person chose those rows, and the sixteen
 * Coursera rows in it came from a search of the site rather than from the API the harvest reads.
 * The harvest adds what it found and touches nothing else. This is the test for that rule, because
 * the failure it prevents is silent - a replace drops every curated row and the file still looks
 * like a catalogue.
 */
const test = require('node:test');
const assert = require('node:assert');
const { mergeArabicCatalogue } = require('../../backend/lib/arabic-catalogue');

const curated = [
  { id: 'ar-almentor-0', title: 'كورس أساسيات إدارة التسعير', provider: 'Almentor', enrollmentUrl: 'https://www.almentor.net/courses/pricing' },
  { id: 'ar-coursera-1741', title: 'قيادة الفرق', provider: 'Coursera', enrollmentUrl: 'https://www.coursera.org/learn/leading-teams-ar' }
];
const harvested = [
  { id: 'coursera-NEW1', title: 'دورة جديدة', provider: 'Coursera', enrollmentUrl: 'https://www.coursera.org/learn/new-one' },
  { id: 'coursera-OLD2', title: 'قيادة الفرق', provider: 'Coursera', enrollmentUrl: 'https://www.coursera.org/learn/leading-teams-ar' }
];

test('a curated row survives a run that has nothing for it', () => {
  const { rows } = mergeArabicCatalogue(curated, []);
  assert.strictEqual(rows.length, curated.length);
  assert.deepStrictEqual(rows[0], curated[0]);
  assert.deepStrictEqual(rows[1], curated[1]);
});

test('a harvested row is added once, and a course already in the file is not added again', () => {
  const { rows, added, alreadyPresent } = mergeArabicCatalogue(curated, harvested);
  assert.strictEqual(added, 1, 'only the course the file did not hold is new');
  assert.strictEqual(alreadyPresent, 1, 'the same course under the harvest id is the same course');
  assert.strictEqual(rows.length, 3);
  assert.deepStrictEqual(rows.slice(0, 2), curated, 'the curated rows keep their place and their content');
  assert.strictEqual(rows[2].id, 'coursera-NEW1');
});

test('a harvested row that carries a curated id does not replace it', () => {
  const clash = [{ id: 'ar-coursera-1741', title: 'something else', provider: 'Coursera', enrollmentUrl: 'https://www.coursera.org/learn/other' }];
  const { rows, added } = mergeArabicCatalogue(curated, clash);
  assert.strictEqual(added, 0);
  assert.strictEqual(rows.length, 2);
  assert.strictEqual(rows[1].title, 'قيادة الفرق', 'the curated title is the one that stays');
});

test('an empty harvest leaves the file exactly as it was', () => {
  const { rows, added, alreadyPresent } = mergeArabicCatalogue(curated, []);
  assert.deepStrictEqual(rows, curated);
  assert.strictEqual(added, 0);
  assert.strictEqual(alreadyPresent, 0);
});

test('rows without an id are refused rather than added nameless', () => {
  const { rows, added } = mergeArabicCatalogue(curated, [{ title: 'no id' }, null, undefined]);
  assert.strictEqual(added, 0);
  assert.strictEqual(rows.length, curated.length);
});
