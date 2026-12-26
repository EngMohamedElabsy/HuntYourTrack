'use strict';
/**
 * A condition that cannot fail is not a check.
 *
 * pendingRemovalIds() in scripts/ci/shipped-course-count.js reports a removal whose row the catalogue
 * does not hold, because a removal that finds no row subtracts nothing and hides the mistake. It asked
 * that question only when the entry carried a date: `row.removed && row.removed > day`. So an undated
 * removal was exempt from the one check that matters, and three entries - course-thndr-0962de,
 * course-arab-academy-for-science-d80c17 and course-maharatech-9dc2e7 - sat in that hole until
 * 23 December, when they were dated 2026-12-12 from the commit that added them (844ec700e).
 *
 * This holds both halves: the rule, and the three entries that were outside it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const { pendingRemovalIds } = require('../../scripts/ci/shipped-course-count');

const ROOT = require('../paths').ROOT;
const counts = { generated: '2026-12-21' };
/* The generation is stated, not read from the checkout: the guard dates the copies by the writers'
 * stamp and only falls back to counts.json when there is none, so a fixture that names a removal
 * dated the 23rd has to say which day its catalogue was written or it is asking about today's tree. */
const generation = '2026-12-21';

test('an undated removal whose row is absent is reported, not skipped', () => {
  assert.throws(
    () => pendingRemovalIds({ catalogue: [{ id: 'a' }], corrections: { removed: [{ id: 'gone' }] }, counts, generation, dropped: [] }),
    /does not hold/,
    'an undated removal must still be asked whether it found its row',
  );
});

test('a dated removal recorded before the catalogue was written is an applied one, not a fault', () => {
  const pending = pendingRemovalIds({
    catalogue: [{ id: 'a' }],
    corrections: { removed: [{ id: 'gone', removed: '2026-12-01' }] },
    counts,
  });
  assert.strictEqual(pending.size, 0, 'a removal dated before the catalogue is applied, and finds no row to report');
});

test('a removal dated after the catalogue is pending, and is reported while its row is gone', () => {
  assert.throws(
    () => pendingRemovalIds({ catalogue: [{ id: 'a' }], corrections: { removed: [{ id: 'gone', removed: '2026-12-23' }] }, counts, generation, dropped: [] }),
    /does not hold/,
  );
});

test('the refusal carries both sides of the comparison it made', () => {
  let message = '';
  try {
    pendingRemovalIds({
      catalogue: [{ id: 'a' }, { id: 'b' }],
      corrections: { removed: [{ id: 'gone', removed: '2026-12-23' }, { id: 'older' }] },
      counts,
      generation,
      dropped: [],
      alsoPresent: new Set(['x']),
    });
  } catch (err) { message = err.message; }
  assert.match(message, /catalogue written 2026-12-21/, 'names the generation it read');
  assert.match(message, /catalogue of 2 row\(s\)/, 'says how many rows that generation holds');
  assert.match(message, /plus 1 id\(s\) from this run/, 'says how many ids the caller supplied');
  assert.match(message, /gone dated 2026-12-23/, 'names the id and the date');
  assert.match(message, /older with no date/, 'and says when an id carries no date');
  assert.match(message, /1 dated after that day, 1 carrying no date/, 'counts both kinds');
});

test('every removal in the shipped document carries the date it was recorded', () => {
  const doc = JSON.parse(fs.readFileSync(path.join(ROOT, 'database', 'registry', 'course-corrections.json'), 'utf-8'));
  const undated = (doc.removed || []).filter((row) => !row.removed).map((row) => row.id);
  assert.deepStrictEqual(undated, [], `these removals carry no date, so no check can ask whether they found their row: ${undated.join(', ')}`);
});
