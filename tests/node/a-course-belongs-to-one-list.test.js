'use strict';
/*
 * One list per course: a row that goes to the Arabic catalogue leaves the English one.
 *
 * The rule was written when the Arabic door was added - "an Arabic course goes to the Arabic catalogue
 * instead of being dropped at the door" - and only half of it was implemented: the merge added the row
 * to the Arabic list and never took it out of the English one. On 25 December the shipped Arabic list
 * grew from 1,757 rows to 2,089 and two Coursera rows sat in both:
 *
 *   coursera-q6Sa3YbsEe-DEBK9SfSQ3Q  أساسيات تكنولوجيا صناعة الأسنان
 *   coursera-4or7mvyNEeyt8Q7irRwuzw  عـــلـم المنـــاعة للجميـــع
 *
 * The repair is not a deletion, it is a move, and a move has to add up: the Arabic count rises by
 * exactly the rows the English catalogue falls by. That is what these tests hold - the row leaves one
 * list and is in the other, the totals are the same total, and a row that only the English catalogue
 * holds is left alone.
 */
const test = require('node:test');
const assert = require('node:assert');

const { mergeArabicCatalogue, withoutMovedToArabic } = require('../../backend/lib/arabic-catalogue');

const row = (id, title, url) => ({ id, title, provider: 'Coursera', platform: 'Coursera', language: 'Arabic', enrollmentUrl: url });

test('a row merged into the Arabic list leaves the English catalogue, and the total does not move', () => {
  const curated = [row('ar-almentor-0', 'كورس أساسيات إدارة التسعير', 'https://www.almentor.net/courses/x')];
  const harvested = [row('coursera-new-1', 'أساسيات تكنولوجيا صناعة الأسنان', 'https://www.coursera.org/learn/new-1')];
  const merged = mergeArabicCatalogue(curated, harvested);
  assert.strictEqual(merged.added, 1);

  const catalogue = [row('coursera-new-1', 'أساسيات تكنولوجيا صناعة الأسنان', 'https://www.coursera.org/learn/new-1'), row('coursera-english-1', 'A course in English', 'https://www.coursera.org/learn/e-1')];
  /* The row is in both lists before the move, so the total is the distinct ids across the two, not
     the sum of their lengths: counting it twice would make a move look like a row appearing. */
  const distinct = new Set([...catalogue.map((r) => r.id), ...merged.rows.map((r) => r.id)]);
  const { rows: kept, moved } = withoutMovedToArabic(catalogue, merged.rows.map((r) => r.id));
  assert.deepStrictEqual(moved, ['coursera-new-1'], 'the row the Arabic list holds is the one that leaves');
  assert.deepStrictEqual(kept.map((r) => r.id), ['coursera-english-1'], 'the English-only row stays');
  assert.strictEqual(new Set([...kept.map((r) => r.id), ...merged.rows.map((r) => r.id)]).size, distinct.size, 'the two lists hold the same rows between them: a move, not a loss');
  assert.strictEqual(kept.length + merged.rows.length, distinct.size, 'and no row is in both lists after the move');
});

test('a row the Arabic list already held is not moved twice, and nothing is taken out that it does not hold', () => {
  const curated = [row('ar-almentor-0', 'كورس', 'https://www.almentor.net/courses/x')];
  const merged = mergeArabicCatalogue(curated, []);
  const catalogue = [row('coursera-english-1', 'A course in English', 'https://www.coursera.org/learn/e-1'), row('course-mit-1', 'A course from MIT', 'https://ocw.mit.edu/x')];
  const { rows: kept, moved } = withoutMovedToArabic(catalogue, merged.rows.map((r) => r.id));
  assert.deepStrictEqual(moved, []);
  assert.strictEqual(kept.length, catalogue.length);
});

test('the Arabic merge still refuses to add a course it already holds by id or by link', () => {
  const curated = [row('coursera-dup-1', 'A course', 'https://www.coursera.org/learn/dup')];
  const harvested = [row('coursera-dup-1', 'A course', 'https://www.coursera.org/learn/dup'), row('coursera-dup-2', 'Same link, other id', 'https://www.coursera.org/learn/dup')];
  const merged = mergeArabicCatalogue(curated, harvested);
  assert.strictEqual(merged.added, 0);
  assert.strictEqual(merged.alreadyPresent, 2);
  assert.strictEqual(merged.rows.length, 1);
});
