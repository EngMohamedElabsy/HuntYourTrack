'use strict';
/**
 * A removal the writers have already applied is not a removal that found no row.
 *
 * scripts/ci/shipped-course-count.js refuses a removal whose row the catalogue does not hold, so a
 * mistyped id is caught instead of silently subtracting nothing. That rule was written while the seed
 * was the only thing applying a removal: the catalogue kept the row and the seed filtered it, so a row
 * absent from the file really was a sign that the id was wrong.
 *
 * It stopped being true when the catalogue writers began dropping removed rows themselves
 * (backend/lib/catalogue-copies.js). On 24 December run 58 dropped coursera-a2asKeq9EemeQRI4Rr1Jpg at
 * step 8, the seed and the export both wrote without it, and the export then refused at step 16:
 * "course-corrections.json removes 1 row(s) that the catalogue written 2026-12-21 does not hold".
 *
 * Two things are wrong there and both are fixed here: a removal a writer dropped has to be told apart
 * from a typo, and the catalogue has to be dated by its own generation stamp rather than by
 * counts.json, which only moves when a run commits and is therefore older than the file.
 *
 * What must NOT change: a removal absent from the catalogue, absent from this run, and absent from the
 * writers' record is still a typo, still fails, and still stops the export.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { pendingRemovalIds } = require('../../scripts/ci/shipped-course-count');
const { writeCatalogueCopies } = require('../../backend/lib/catalogue-copies');

const ROOT = require('../paths').ROOT;

const corrections = {
  removed: [{ id: 'coursera-a2asKeq9EemeQRI4Rr1Jpg', title: 'hao-public', removed: '2026-12-23', why: 'a test fixture' }],
};
const shipped = [{ id: 'course-real' }];

test('a removal a writer dropped is not read as a removal that found no row', () => {
  const pending = pendingRemovalIds({
    catalogue: shipped,
    corrections,
    counts: { generated: '2026-12-21' },
    generation: '2026-12-24',
    dropped: ['coursera-a2asKeq9EemeQRI4Rr1Jpg'],
  });
  assert.strictEqual(pending.size, 0, 'the row is gone because a writer took it out, not because the id was wrong');
});

test('the same removal, recorded after the copies were written and not dropped by anyone, still fails and still names the id', () => {
  /* This is the typo case, and it is the half that matters: the id is dated the 23rd, the copies were
     written on the 22nd, no writer recorded dropping it, and the catalogue does not hold it. Nothing
     about that has an innocent reading. */
  assert.throws(
    () => pendingRemovalIds({
      catalogue: shipped,
      corrections,
      counts: { generated: '2026-12-21' },
      generation: '2026-12-22',
      dropped: [],
    }),
    (err) => {
      assert.match(err.message, /does not hold/, 'the failure is the one the guard always gave');
      assert.match(err.message, /coursera-a2asKeq9EemeQRI4Rr1Jpg dated 2026-12-23/, 'and it names the removal it could not find');
      assert.match(err.message, /0 id\(s\) a writer recorded dropping/, 'a reader can see the record was consulted and was empty');
      return true;
    },
  );
});

test('a removal the writers recorded is excused even when it is newer than the copies', () => {
  /* The other side of the same case: the id is dated after the copies were written, so by date alone
     it should still have been there - and it is gone because a writer took it out and said so. */
  const pending = pendingRemovalIds({
    catalogue: shipped,
    corrections,
    counts: { generated: '2026-12-21' },
    generation: '2026-12-22',
    dropped: ['coursera-a2asKeq9EemeQRI4Rr1Jpg'],
  });
  assert.strictEqual(pending.size, 0);
});

test('the catalogue is dated by its own generation stamp, not by counts.json', () => {
  /* The removal is dated the 23rd. counts.json says the catalogue was written on the 21st, which made
     a file written on the 24th look two days older than it was. The stamp says the 24th, so the
     removal is not newer than the catalogue and there is nothing dangling to explain. */
  const withStamp = pendingRemovalIds({
    catalogue: shipped,
    corrections,
    counts: { generated: '2026-12-21' },
    generation: '2026-12-24',
    dropped: [],
  });
  assert.strictEqual(withStamp.size, 0);
  /* The same removal against a stamp older than it is a removal recorded after the copy was written,
     so its row should still have been there and its absence has to be explained. */
  assert.throws(
    () => pendingRemovalIds({
      catalogue: shipped,
      corrections,
      counts: { generated: '2026-12-21' },
      generation: '2026-12-22',
      dropped: [],
    }),
    /does not hold/,
  );
});

test('the writers record what they dropped and stamp the generation they wrote', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dropped-record-'));
  fs.mkdirSync(path.join(root, 'database', 'registry'), { recursive: true });
  fs.writeFileSync(path.join(root, 'database', 'registry', 'course-corrections.json'), JSON.stringify(corrections), 'utf8');
  const copy = path.join(root, 'database', 'registry', 'courses-catalog.json');

  const first = writeCatalogueCopies([{ id: 'course-real' }, { id: 'coursera-a2asKeq9EemeQRI4Rr1Jpg' }], {
    copies: [{ path: copy }], root, today: '2026-12-24',
  });
  assert.deepStrictEqual(first.dropped.map((row) => row.id), ['coursera-a2asKeq9EemeQRI4Rr1Jpg']);
  assert.strictEqual(first.recorded.added, 1, 'the drop is recorded the moment it happens');

  const record = JSON.parse(fs.readFileSync(path.join(root, 'database', 'registry', 'removed-rows-dropped.json'), 'utf8'));
  assert.strictEqual(record.rows.length, 1);
  assert.strictEqual(record.rows[0].id, 'coursera-a2asKeq9EemeQRI4Rr1Jpg');
  assert.strictEqual(record.rows[0].dropped, '2026-12-24', 'the record says when it went');
  assert.strictEqual(record.rows[0].reason, 'a test fixture', 'and carries the reason the corrections document gives');

  const stamp = JSON.parse(fs.readFileSync(path.join(root, 'database', 'registry', 'catalogue-generation.json'), 'utf8'));
  assert.strictEqual(stamp.generated, '2026-12-24', 'the copies carry the day they were written');
  assert.deepStrictEqual(stamp.copies, ['database/registry/courses-catalog.json'], 'and name the copies the stamp is about');

  /* A second write of the same catalogue does not double the record: the list is a set of ids, and a
     record that grows a row per run would be unreadable within a week. */
  const second = writeCatalogueCopies([{ id: 'course-real' }, { id: 'coursera-a2asKeq9EemeQRI4Rr1Jpg' }], {
    copies: [{ path: copy }], root, today: '2026-12-25',
  });
  assert.strictEqual(second.recorded.added, 0);
  const again = JSON.parse(fs.readFileSync(path.join(root, 'database', 'registry', 'removed-rows-dropped.json'), 'utf8'));
  assert.strictEqual(again.rows.length, 1, 'the id is recorded once, however many runs drop it');
});

test('the export hands the guard the writers\' record and the copies\' stamp', () => {
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'export', 'frontend-data.js'), 'utf8');
  assert.match(src, /dropped:\s*droppedIds\(\)/, 'the export must pass the ids the writers recorded dropping');
  assert.match(src, /generation:\s*catalogueGeneration\(\)/, 'and the day the copies were written, not counts.json');
});
