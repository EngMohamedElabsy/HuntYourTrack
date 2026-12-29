'use strict';
/**
 * A removal this run recorded is asked about the catalogue this run is building.
 *
 * On 23 December the nightly fetched mit-learn-3345, merged it into mit-learn-117452, and recorded the
 * merge as a removal dated that day. The export then refused: "course-corrections.json removes 1
 * row(s) that the catalogue written 2026-12-21 does not hold: mit-learn-3345". Both statements were
 * true and they were about different generations of the same file - the row is in what the harvest
 * published and not in the copy the export was comparing against, which was written two days earlier.
 *
 * The guard now takes the ids the caller is about to write, so a merge the run explains is not read as
 * a stale entry, and its message says which generations it compared.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { pendingRemovalIds } = require('../../scripts/ci/shipped-course-count');

const counts = { generated: '2026-12-21' };
const shipped = [{ id: 'mit-learn-117452' }];
const corrections = { removed: [{ id: 'mit-learn-3345', removed: '2026-12-23' }] };

test('a removal absent from the shipped copy but present in what this run fetched is not dangling', () => {
  const pending = pendingRemovalIds({
    catalogue: shipped,
    corrections,
    counts,
    alsoPresent: new Set(['mit-learn-3345', 'mit-learn-117452']),
  });
  assert.strictEqual(pending.size, 0, 'the merged row is not in the shipped copy, so the removal takes nothing out of it');
});

test('the same removal without the run\'s own ids is reported, and names both generations', () => {
  /* The generation is stated here rather than read from the checkout: the point of the test is what
     the guard does with a removal newer than the copies, and the checkout's own stamp moves nightly. */
  /* `dropped: []` as well as the generation: the writers' record is read from the checkout by
     default, and a run whose harvest dropped a hundred rows can hold this fixture's id in it, which
     turned the expected failure into a pass on a built tree and a failure in CI. */
  const generation = '2026-12-21';
  assert.throws(
    () => pendingRemovalIds({ catalogue: shipped, corrections, counts, generation, dropped: [] }),
    /does not hold/,
  );
  assert.throws(
    () => pendingRemovalIds({ catalogue: shipped, corrections, counts, generation, dropped: [] }),
    /2026-12-21/,
    'the message names the catalogue it compared against',
  );
});

test('the export asks with the ids the harvest published and the ids the merge took out', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'export', 'frontend-data.js'), 'utf-8');
  assert.match(src, /harvestedIds\(\)/, 'the export must pass the harvest\'s ids, or a merge recorded this run stops it');
  assert.match(src, /MERGE\.ids/, 'the export must pass the ids the merge pass removed: by export time neither catalogue holds them');
});

test('a merge records the ids it took out in the writers\' dropped record', () => {
  /* The record is what tells the guard a removal was applied rather than mistyped. A merge is a
     writer: it takes rows out of the catalogue and lists them as removals, so the export and the
     count guard have to be able to see that the row went on purpose. Run 63 stopped at its test step
     because its own merge (mit-learn-3345 into mit-learn-117452) read as a typo. */
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'ci', 'course-merges.js'), 'utf-8');
  assert.match(src, /recordDropped\(/, 'course-merges must write the dropped record');
  assert.match(src, /applied\.removed\.map/, 'and it must name every id it removed, not a sample');
});

test('the merge report carries the ids it removed, not only the count', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'ci', 'course-merges.js'), 'utf-8');
  assert.match(src, /removedIds: applied\.removed/, 'the report is the only place the export can learn which rows the merge took out');
  const { readMergeReport } = require('../../scripts/lib/merge-floor');
  const fs2 = require('fs');
  const os = require('os');
  const file = path.join(os.tmpdir(), `merge-report-${process.pid}.json`);
  fs2.writeFileSync(file, JSON.stringify({ removed: 2, removedIds: ['a', 'b'], rows: 10 }));
  const report = readMergeReport(['--merged-file', file]);
  assert.deepStrictEqual(report.ids, ['a', 'b']);
});
