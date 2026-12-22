'use strict';
/**
 * The catalogue ships in three copies, and a row is written to all three or to none.
 *
 * These are the rules the writers are held to, tested without a database and without the 34,000-row
 * files: the removal list is read rather than assumed empty, the rows it names never reach a copy,
 * every copy named is written from the same rows, and a write that would leave one copy behind says
 * which one. The five failing nights in December 2026 were all one of these rules broken in the
 * writer, so the writer's own tests are where they belong.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  readRemovals,
  withoutRemoved,
  writeCatalogueCopies,
  copyDisagreements,
  describeDisagreements,
} = require('../backend/lib/catalogue-copies');

function workspace() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'catalogue-copies-'));
}

function writeCorrections(root, removed) {
  const dir = path.join(root, 'database', 'registry');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'course-corrections.json');
  fs.writeFileSync(file, JSON.stringify({ corrections: [], removed }), 'utf8');
  return file;
}

const rows = [
  { id: 'course-a', title: 'A' },
  { id: 'course-gone', title: 'Gone' },
  { id: 'course-b', title: 'B' },
];

test('the removal list is read with its reasons', () => {
  const root = workspace();
  writeCorrections(root, [{ id: 'course-gone', reason: 'not a course: a listing page' }]);
  const removals = readRemovals({ root });
  assert.strictEqual(removals.size, 1);
  assert.strictEqual(removals.get('course-gone').reason, 'not a course: a listing page');
});

test('a missing removal list stops the reader instead of reading as nothing removed', () => {
  const root = workspace();
  assert.throws(() => readRemovals({ root }), /could not be read/);
});

test('a removal list without a removed array stops the reader', () => {
  const root = workspace();
  const dir = path.join(root, 'database', 'registry');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'course-corrections.json'), JSON.stringify({ corrections: [] }), 'utf8');
  assert.throws(() => readRemovals({ root }), /no "removed" list/);
});

test('the rows a page check removed are the rows that do not survive', () => {
  const root = workspace();
  writeCorrections(root, [{ id: 'course-gone', reason: 'the same course as another row' }]);
  const { rows: kept, dropped } = withoutRemoved(rows, readRemovals({ root }));
  assert.deepStrictEqual(kept.map((row) => row.id), ['course-a', 'course-b']);
  assert.deepStrictEqual(dropped, [{ id: 'course-gone', reason: 'the same course as another row' }]);
});

test('every copy named is written from the same rows, without the removed one', () => {
  const root = workspace();
  writeCorrections(root, [{ id: 'course-gone', reason: 'not a course' }]);
  const copies = [
    { path: path.join(root, 'database', 'nosql', 'courses-catalog.json') },
    { path: path.join(root, 'frontend', 'data', 'courses-catalog.json') },
    { path: path.join(root, 'database', 'registry', 'courses-catalog.json'), compact: true },
  ];
  const written = writeCatalogueCopies(rows, { copies, root });
  assert.strictEqual(written.rows, 2);
  assert.deepStrictEqual(written.dropped.map((row) => row.id), ['course-gone']);
  for (const copy of copies) {
    const parsed = JSON.parse(fs.readFileSync(copy.path, 'utf8'));
    assert.deepStrictEqual(parsed.map((row) => row.id), ['course-a', 'course-b']);
  }
  // the registry copy is compact because that is how it has always been written, and a format change
  // here would be a half-million-line diff hiding the rows that actually moved
  assert.ok(!fs.readFileSync(copies[2].path, 'utf8').includes('\n'));
  assert.ok(fs.readFileSync(copies[0].path, 'utf8').endsWith('\n'));
});

test('a copy that cannot be written names the copies it would have left behind', () => {
  const root = workspace();
  writeCorrections(root, []);
  const blocked = path.join(root, 'blocked');
  fs.writeFileSync(blocked, 'not a directory', 'utf8');
  assert.throws(
    () => writeCatalogueCopies(rows, {
      copies: [
        { path: path.join(root, 'database', 'nosql', 'courses-catalog.json') },
        { path: path.join(blocked, 'courses-catalog.json') },
      ],
      root,
    }),
    (err) => {
      assert.match(err.message, /blocked\/courses-catalog\.json could not be written/);
      assert.match(err.message, /already written: database\/nosql\/courses-catalog\.json/);
      assert.match(err.message, /would have been left behind: blocked\/courses-catalog\.json/);
      return true;
    },
  );
});

test('a write with no destination is a failure, not a silent success', () => {
  const root = workspace();
  writeCorrections(root, []);
  assert.throws(() => writeCatalogueCopies(rows, { copies: [], root }), /at least one copy/);
});

test('a sibling copy holding a row the shipped copy does not is a disagreement that names the copy', () => {
  const root = workspace();
  writeCorrections(root, []);
  const registry = path.join(root, 'database', 'registry', 'courses-catalog.json');
  const nosql = path.join(root, 'database', 'nosql', 'courses-catalog.json');
  fs.mkdirSync(path.dirname(registry), { recursive: true });
  fs.mkdirSync(path.dirname(nosql), { recursive: true });
  fs.writeFileSync(registry, JSON.stringify([{ id: 'course-a' }, { id: 'course-left-behind' }]), 'utf8');
  fs.writeFileSync(nosql, JSON.stringify([{ id: 'course-a' }]), 'utf8');
  const problems = copyDisagreements([{ id: 'course-a' }], { root });
  assert.strictEqual(problems.length, 1);
  assert.strictEqual(problems[0].file, path.join('database', 'registry', 'courses-catalog.json'));
  assert.deepStrictEqual(problems[0].extra, ['course-left-behind']);
  assert.deepStrictEqual(problems[0].missing, []);
  const [line] = describeDisagreements(problems);
  assert.match(line, /database\/registry\/courses-catalog\.json/);
  assert.match(line, /1 course\(s\)/);
  assert.match(line, /course-left-behind/);
});

test('copies that agree, and copies that are not there yet, are not disagreements', () => {
  const root = workspace();
  const registry = path.join(root, 'database', 'registry', 'courses-catalog.json');
  fs.mkdirSync(path.dirname(registry), { recursive: true });
  fs.writeFileSync(registry, JSON.stringify([{ id: 'course-a' }, { id: 'course-b' }]), 'utf8');
  assert.deepStrictEqual(copyDisagreements([{ id: 'course-b' }, { id: 'course-a' }], { root }), []);
  // the nosql copy is absent: there is nothing it would be left holding
  assert.deepStrictEqual(copyDisagreements([{ id: 'course-a' }], { root: workspace() }), []);
});

test('a sibling copy that does not parse is a disagreement rather than a pass', () => {
  const root = workspace();
  const registry = path.join(root, 'database', 'registry', 'courses-catalog.json');
  fs.mkdirSync(path.dirname(registry), { recursive: true });
  fs.writeFileSync(registry, '[{', 'utf8');
  const problems = copyDisagreements([{ id: 'course-a' }], { root });
  assert.strictEqual(problems.length, 1);
  assert.ok(problems[0].unreadable);
  assert.match(describeDisagreements(problems)[0], /does not parse/);
});
