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

const { writeCatalogueCopies, recordDropped, readDroppedRecord } = require('../backend/lib/catalogue-copies');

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

test('a row the record names may leave; a row nothing names still stops the write', () => {
  const { root, copy } = workspace();
  writeCatalogueCopies([row('a'), row('b'), row('c')], { copies: [{ path: copy }], root, today: '2026-12-24' });

  assert.throws(
    () => writeCatalogueCopies([row('a')], { copies: [{ path: copy }], root, today: '2026-12-25' }),
    /with nothing saying why: b .*c/,
    'two rows gone and nothing recorded is still a loss',
  );

  recordDropped([
    { id: 'b', url: 'https://x/b', status: 404, reason: 'the course link check recorded the URL as 404' },
    { id: 'c', url: 'https://x/c', status: 404, reason: 'the course link check recorded the URL as 404' },
  ], { root, today: '2026-12-25' });

  const written = writeCatalogueCopies([row('a')], { copies: [{ path: copy }], root, today: '2026-12-25' });
  assert.strictEqual(written.rows, 1, 'a prune the pipeline recorded is not a loss');
});
