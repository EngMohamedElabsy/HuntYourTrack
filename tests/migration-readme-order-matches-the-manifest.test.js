'use strict';
/*
 * The run order is written down twice: database/mysql/manifest.json, and a table in
 * database/mysql/core/README.md. A second copy of a value that nothing checks drifts - that is the
 * whole lesson of the data files (counts.json against data-floor.json, provider-coverage.json's
 * three totals), and the run order for the database is a worse thing to have drift than a count.
 *
 * So the copy is checked instead of trusted: every row of that table must name a core file the
 * manifest lists, with the seq the manifest gives it, and every core file in the manifest must be
 * in the table. A person adding a core migration updates the table or this test says so.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const MANIFEST = path.join(ROOT, 'database', 'mysql', 'manifest.json');
const README = path.join(ROOT, 'database', 'mysql', 'core', 'README.md');

const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
const coreSeq = new Map();
for (const entry of manifest.migrations) {
  if (entry.folder === 'core') coreSeq.set(entry.file, entry.seq);
}

/** the `| seq | file | what it does |` rows of the README, read as data */
function tableRows() {
  const rows = [];
  for (const line of fs.readFileSync(README, 'utf8').split('\n')) {
    const cells = line.split('|').map((cell) => cell.trim());
    if (cells.length < 4) continue;
    const seq = Number(cells[1]);
    const file = cells[2].replace(/`/g, '');
    if (!Number.isInteger(seq) || !file.endsWith('.sql')) continue;
    rows.push({ seq, file });
  }
  return rows;
}

test('every row of the core README table matches the manifest', () => {
  const rows = tableRows();
  assert.ok(rows.length > 0, 'the README table was not found - did its shape change?');
  for (const row of rows) {
    assert.ok(coreSeq.has(row.file),
      `${row.file} is in the README table but not in the manifest as a core migration`);
    assert.strictEqual(row.seq, coreSeq.get(row.file),
      `${row.file} is seq ${row.seq} in the README and seq ${coreSeq.get(row.file)} in the manifest`);
  }
});

test('every core migration in the manifest is in the README table', () => {
  const listed = new Set(tableRows().map((row) => row.file));
  const missing = [...coreSeq.keys()].filter((file) => !listed.has(file));
  assert.deepStrictEqual(missing, [],
    'a core migration is in the manifest and not in the README table, so the copy is behind the list');
});
