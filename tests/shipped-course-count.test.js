/* The count the smoke compares the seed against is the file less the removals the seed filters.
 *
 * On 23 December the full stack smoke went red with `courses=34300 (file 34454)`: the link check had
 * recorded 154 rows for removal, seed.js:283 filters that list, and the step counted the file. The
 * number has to come from the same rule the product applies, so it lives in
 * scripts/ci/shipped-course-count.js; this holds that script to the rule and to the two ways it could
 * quietly subtract nothing.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { shippedCourseCount, catalogueDay } = require('../scripts/ci/shipped-course-count');

const rows = (...ids) => ids.map((id) => ({ id, title: `row ${id}` }));
const counts = (generated) => ({ generated });

test('a removal that is still in the file comes off the count', () => {
  const catalogue = rows('a', 'b', 'c');
  const corrections = { removed: [{ id: 'b', removed: '2026-12-23', reason: '404' }] };
  assert.strictEqual(shippedCourseCount({ catalogue, corrections, counts: counts('2026-12-21') }), 2);
});

test('a removal already gone from the file subtracts nothing and is not a failure', () => {
  const catalogue = rows('a', 'b');
  const corrections = { removed: [{ id: 'gone', removed: '2026-12-15' }] };
  assert.strictEqual(shippedCourseCount({ catalogue, corrections, counts: counts('2026-12-21') }), 2);
});

test('a removal dated after the catalogue that finds no row is refused as a typo', () => {
  const catalogue = rows('a', 'b');
  const corrections = { removed: [{ id: 'course-typo', removed: '2026-12-23' }] };
  assert.throws(
    () => shippedCourseCount({ catalogue, corrections, counts: counts('2026-12-21') }),
    /course-typo.*subtracts nothing/,
  );
});

test('a corrections document that cannot be read is an error, not a silent full count', () => {
  assert.throws(
    () => shippedCourseCount({ catalogue: rows('a'), corrections: null, counts: counts('2026-12-21') }),
    /the corrections document/,
  );
});

test('counts.json without a catalogue date is reported rather than assumed', () => {
  assert.strictEqual(catalogueDay({}), '');
  assert.strictEqual(catalogueDay({ generated: '2026-12-21' }), '2026-12-21');
  const catalogue = rows('a', 'b');
  const corrections = { removed: [{ id: 'b', removed: '2026-12-23' }] };
  assert.strictEqual(shippedCourseCount({ catalogue, corrections, counts: counts('') }), 1);
});

test('the shipped tree counts the rows the seed writes', () => {
  const root = path.join(__dirname, '..');
  const catalogue = JSON.parse(fs.readFileSync(path.join(root, 'frontend', 'data', 'courses-catalog.json'), 'utf-8'));
  const corrections = JSON.parse(fs.readFileSync(path.join(root, 'database', 'registry', 'course-corrections.json'), 'utf-8'));
  const gone = new Set((corrections.removed || []).map((row) => String(row.id)));
  const kept = catalogue.filter((row) => !gone.has(String(row.id))).length;
  assert.strictEqual(shippedCourseCount(), kept);
  assert.ok(kept <= catalogue.length, 'the seed cannot write more rows than the file holds');
  assert.ok(kept >= catalogue.length * 0.95, 'a removal pass that takes more than 5% of the catalogue is not a link check');
});
