'use strict';
/*
 * A removal the pipeline performed, and recorded, is not a row that vanished.
 *
 * On 24 December the link check took four Pearson rows out because their pages answer 404. That is
 * correct work, and the writer's guard refused the run for it - the guard could not tell those four
 * from the nineteen rows that left with nothing saying why. A guard that fires on correct work gets
 * loosened by the next person to hit it, which is how the no-loss allowance came to exist.
 *
 * So the prune records what it takes - the id, the url, the status and the reason - in the same
 * record the writer already keeps for removals, and the guard treats an id in that record as named.
 * A row in the copy and absent from the write, with no record anywhere, still stops the run.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { writeCatalogueCopies, recordDropped, readDroppedRecord } = require('../../backend/lib/catalogue-copies');

const row = (id) => ({ id, title: `The ${id} course`, provider: 'P', enrollmentUrl: `https://x/${id}`, description: 'A sentence the source published here.' });

function workspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-prune-'));
  const dir = path.join(root, 'database', 'registry');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'course-corrections.json'), JSON.stringify({ removed: [] }));
  return { root, copy: path.join(dir, 'courses-catalog.json') };
}

test('the prune records the url and the status with the id', () => {
  const { root } = workspace();
  recordDropped([{ id: 'course-404', url: 'https://x/course-404', status: 404, reason: 'the course link check recorded the URL as 404' }], { root, today: '2026-12-24' });
  const entry = readDroppedRecord({ root }).rows.find((r) => r.id === 'course-404');
  assert.strictEqual(entry.status, 404);
  assert.strictEqual(entry.url, 'https://x/course-404');
  assert.match(entry.reason, /404/);
});

test('a row the record names may leave; a row nothing names is kept and recorded once', () => {
  const { root, copy } = workspace();
  writeCatalogueCopies([row('a'), row('b'), row('c')], { copies: [{ path: copy }], root, today: '2026-12-24' });

  /* A fetch that stops listing a row is not evidence the row is gone. On 24 December nineteen rows
     left the write that way, every one of them a course whose own page answers 200 and whose slug
     the API still returns, and the run went red every night for a week. The writer now keeps them
     and records each one once, with its url and the day, so "absent from the listing" is written
     down as the fact it is instead of being read as a deletion. */
  const kept = writeCatalogueCopies([row('a')], { copies: [{ path: copy }], root, today: '2026-12-25' });
  assert.strictEqual(kept.rows, 3, 'the two rows the fetch did not return are still in the write');
  const record = JSON.parse(fs.readFileSync(path.join(root, 'database', 'registry', 'rows-kept.json'), 'utf-8'));
  assert.deepStrictEqual(record.rows.map((entry) => entry.id), ['b', 'c'], 'each kept row is recorded once, by id');
  assert.strictEqual(record.rows[0].kept, '2026-12-25', 'with the day it was kept');
  assert.match(record.rows[0].reason, /not gone until a page says so/, 'and with the rule that kept it');

  const again = writeCatalogueCopies([row('a')], { copies: [{ path: copy }], root, today: '2026-12-26' });
  assert.strictEqual(again.rows, 3);
  const twice = JSON.parse(fs.readFileSync(path.join(root, 'database', 'registry', 'rows-kept.json'), 'utf-8'));
  assert.strictEqual(twice.rows.length, 2, 'a second night does not record the same row again');

  recordDropped([
    { id: 'b', url: 'https://x/b', status: 404, reason: 'the course link check recorded the URL as 404' },
    { id: 'c', url: 'https://x/c', status: 404, reason: 'the course link check recorded the URL as 404' },
  ], { root, today: '2026-12-25' });

  const written = writeCatalogueCopies([row('a')], { copies: [{ path: copy }], root, today: '2026-12-25' });
  assert.strictEqual(written.rows, 1, 'a prune the pipeline recorded is not a loss');
});
