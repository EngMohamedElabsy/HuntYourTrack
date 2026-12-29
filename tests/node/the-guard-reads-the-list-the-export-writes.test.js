/* THE GUARD ASKS THE FILE THE EXPORT WRITES.

   On the night of 26 December the no-loss check refused a run that had done nothing wrong: the
   fetch moved two Arabic-primary courses out of the English catalogue on purpose, declared them in
   database/registry/moved-to-arabic.json, and readArabicIds went looking for them in
   database/nosql/courses-arabic.json - a path nothing had written since 8 December, 1,757 rows
   behind the copy that ships. The guard was right to refuse a declaration it could not verify. What
   was wrong was where it looked.

   That is the same shape as the retired-copy test that named two files instead of reading the tree:
   a guard pointing at a path nobody writes is invisible until the night it matters. So this test
   does not name the two files and hope they stay in step. It proves which file the guard reads, and
   it holds that file to the one the export declares it writes. */
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const { readArabicIds, ARABIC_LIST } = require('../../backend/lib/arabic-catalogue');

/** a scratch root holding one file at `relative`, so a read can only come from where we put it */
function rootWith(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-arabic-list-'));
  for (const [relative, rows] of Object.entries(files)) {
    const target = path.join(dir, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, JSON.stringify(rows));
  }
  return dir;
}

test('the guard reads the shipped Arabic list and not the nosql leftover', () => {
  const root = rootWith({
    'frontend/data/courses-arabic.json': [{ id: 'shipped-1' }, { id: 'shipped-2' }],
    'database/nosql/courses-arabic.json': [{ id: 'leftover-1' }],
  });
  const ids = readArabicIds({ root });
  assert.ok(ids, 'the list is there, so the guard has an answer rather than null');
  assert.ok(ids.has('shipped-1') && ids.has('shipped-2'), 'the ids the shipped copy holds are the ones checked');
  assert.ok(!ids.has('leftover-1'), 'a file at the retired nosql path is not read, even when it exists');
  assert.strictEqual(ARABIC_LIST, path.join('frontend', 'data', 'courses-arabic.json'));
});

test('the list the guard reads is the list the export writes', () => {
  /* The export names its output directory once (scripts/export/frontend-data.js, SHIPPED_DATA) and
     its files in FILES. Reading that source rather than importing the module keeps this a check of
     the export's own declaration: importing it opens the database. */
  const source = fs.readFileSync(path.join(ROOT, 'scripts', 'export', 'frontend-data.js'), 'utf8');
  assert.match(source, /const SHIPPED_DATA = path\.join\(ROOT, 'frontend', 'data'\);/, 'the export still writes into frontend/data');
  assert.match(source, /name: 'courses-arabic\.json'/, 'the export still writes courses-arabic.json');
  assert.strictEqual(path.dirname(ARABIC_LIST), path.join('frontend', 'data'), 'the guard reads from the directory the export writes into');
});

test('the shipped list is in the tree and the retired copy is gone', () => {
  const shipped = path.join(ROOT, ARABIC_LIST);
  assert.ok(fs.existsSync(shipped), 'the file the guard reads exists in this checkout');
  const rows = JSON.parse(fs.readFileSync(shipped, 'utf8'));
  assert.ok(Array.isArray(rows) && rows.length > 0, 'and it holds rows rather than being an empty shell');
  assert.ok(!fs.existsSync(path.join(ROOT, 'database', 'nosql', 'courses-arabic.json')), 'the leftover the guard used to read was deleted, so it cannot come back as the answer');
});
