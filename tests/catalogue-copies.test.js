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
    { path: path.join(root, 'database', 'mongodb', 'courses-catalog.json') },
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
        { path: path.join(root, 'database', 'mongodb', 'courses-catalog.json') },
        { path: path.join(blocked, 'courses-catalog.json') },
      ],
      root,
    }),
    (err) => {
      assert.match(err.message, /blocked\/courses-catalog\.json could not be written/);
      /* database/nosql is database/mongodb since the tree rename of 28 December; the copy the message
         names is the same copy, at the name the tree gives it now. */
      assert.match(err.message, /already written: database\/mongodb\/courses-catalog\.json/);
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
  const nosql = path.join(root, 'database', 'mongodb', 'courses-catalog.json');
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

/*
 * The six rows the nightly of 22 December 2026 failed on carried a description the provider feed had
 * handed over in four characters ("hao"), and nothing recording where it came from, so the count check
 * read it as a stub - a value we had made up - and stopped the run before it committed. It was not
 * ours, but nothing said so, and a card printing "hao" tells a visitor less than a card printing no
 * description at all. The writer drops the text, the check keeps rejecting one, and both read the
 * same minimum from backend/lib/description-minimum.js so neither can drift from the other.
 */
test('a description under the minimum with no recorded source is written empty, not shipped as a stub', () => {
  const root = workspace();
  writeCorrections(root, []);
  const file = path.join(root, 'database', 'registry', 'courses-catalog.json');
  const written = writeCatalogueCopies([
    { id: 'course-stub', title: 'hao-public', description: 'hao' },
    { id: 'course-short-sourced', title: 'Trello', description: 'Create user stories in Trello.', descriptionSource: 'page' },
    { id: 'course-long', title: 'Long', description: 'A description long enough to be a sentence, and then some.' },
    { id: 'course-none', title: 'None', description: '' },
  ], { copies: [{ path: file }], root });
  const byId = new Map(JSON.parse(fs.readFileSync(file, 'utf8')).map((row) => [row.id, row]));
  assert.strictEqual(byId.get('course-stub').description, '', 'a four-character description with no source is a stub and ships as empty');
  assert.strictEqual(byId.get('course-short-sourced').description, 'Create user stories in Trello.', 'the provider\'s own short sentence ships when the row records where it came from');
  assert.strictEqual(byId.get('course-long').description, 'A description long enough to be a sentence, and then some.');
  assert.strictEqual(byId.get('course-none').description, '');
  assert.deepStrictEqual(written.stubbed, [{ id: 'course-stub', length: 3 }]);
});

test('the key order of a row whose description is dropped is the order it was written in', () => {
  const root = workspace();
  writeCorrections(root, []);
  const file = path.join(root, 'database', 'registry', 'courses-catalog.json');
  writeCatalogueCopies([{ id: 'course-stub', title: 'hao-public', description: 'hao', track: 'Data' }], { copies: [{ path: file }], root });
  const row = JSON.parse(fs.readFileSync(file, 'utf8'))[0];
  assert.deepStrictEqual(Object.keys(row), ['id', 'title', 'description', 'track']);
});

test('the check and the writer read one minimum, so neither can drift from the other', () => {
  const guard = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'ci', 'verify-data-counts.js'), 'utf8');
  assert.ok(
    /require\(['"]\.\.\/\.\.\/backend\/lib\/description-minimum['"]\)/.test(guard),
    'verify-data-counts.js has to import the minimum from backend/lib/description-minimum.js; a second 40 in the guard is the drift this test exists for',
  );
  assert.ok(!/^const MIN_DESCRIPTION_CHARS = \d+;/m.test(guard), 'the guard must not define its own minimum');
});

/* A provider's form is not a description.
 *
 * Run #64's built tree held two rows whose registry copy carried text and whose shipped copy was
 * empty: "R Programming Capstone" and, literally, "INSERT COURSE DESCRIPTION". The export blanked
 * both; the writer blanked neither. Blanking a form label is right, blanking a sentence is not, and
 * the rule that tells them apart is the list verify-data-counts has always refused
 * (backend/lib/placeholder-descriptions.js). It belongs where the text is written, so both copies
 * say the same thing and the projection check is not asked about a row whose card prints nothing.
 */
test('a description that is a provider form is written empty, and a short sentence is kept', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { writeCatalogueCopies } = require('../backend/lib/catalogue-copies');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-placeholder-'));
  fs.mkdirSync(path.join(root, 'database', 'registry'), { recursive: true });
  fs.writeFileSync(path.join(root, 'database', 'registry', 'course-corrections.json'), JSON.stringify({ removed: [] }));
  const copy = path.join(root, 'database', 'registry', 'courses-catalog.json');
  writeCatalogueCopies([
    { id: 'a', title: 'A', description: 'INSERT COURSE DESCRIPTION' },
    { id: 'b', title: 'B', description: 'R Programming Capstone', descriptionSource: 'coursera-api' },
    { id: 'c', title: 'C', description: 'TBD' },
  ], { copies: [{ path: copy }], root, today: '2026-12-24' });
  const written = JSON.parse(fs.readFileSync(copy, 'utf-8'));
  const byId = Object.fromEntries(written.map((row) => [row.id, row.description]));
  assert.strictEqual(byId.a, '', 'a form label is written empty');
  assert.strictEqual(byId.c, '', 'so is TBD');
  assert.strictEqual(byId.b, 'R Programming Capstone', 'a short sentence the source published is kept');
});

/* A run that loses rows has to name them.
 *
 * On 24 December the Coursera fetch returned eight fewer rows than the catalogue held, none of them
 * in course-corrections.json's `removed` list, and every guard passed because eight is inside the
 * 692-row no-loss allowance. A threshold is not a declaration. The writer sees the copy on disk and
 * the rows it is about to write, so it is where an unnamed loss is caught. */
test('a row that would leave the catalogue with nothing saying why stops the write', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { writeCatalogueCopies } = require('../backend/lib/catalogue-copies');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-loss-'));
  const dir = path.join(root, 'database', 'registry');
  fs.mkdirSync(dir, { recursive: true });
  const copy = path.join(dir, 'courses-catalog.json');
  const corrections = path.join(dir, 'course-corrections.json');
  fs.writeFileSync(corrections, JSON.stringify({ removed: [] }));
  const row = (id) => ({ id, title: `The ${id} course`, provider: 'P', enrollmentUrl: `https://x/${id}`, description: 'A sentence the source published here.' });
  writeCatalogueCopies([row('a'), row('b')], { copies: [{ path: copy }], root, today: '2026-12-24' });

  /* The rule changed on 24 December: a row absent from the fetch is kept and recorded, because a
     page is the authority on whether a course exists and a listing is not. The row still has to be
     named - the line the writer prints carries its id, provider and title - but naming it keeps it
     rather than stopping the night. */
  const keptWrite = writeCatalogueCopies([row('a')], { copies: [{ path: copy }], root, today: '2026-12-25' });
  assert.strictEqual(keptWrite.rows, 2, 'the row the fetch stopped returning is kept in the write');
  const record = JSON.parse(fs.readFileSync(path.join(dir, 'rows-kept.json'), 'utf-8'));
  assert.deepStrictEqual(record.rows.map((entry) => entry.id), ['b']);
  assert.strictEqual(record.rows[0].url, 'https://x/b', 'the record carries the url a reader can open');

  fs.writeFileSync(corrections, JSON.stringify({ removed: [{ id: 'b', removed: '2026-12-25', reason: 'the provider stopped listing it' }] }));
  const written = writeCatalogueCopies([row('a')], { copies: [{ path: copy }], root, today: '2026-12-25' });
  assert.strictEqual(written.rows, 1, 'a row the corrections document names may leave');
});

/* A row present in both copies with the wrong text is not a missing id.
 *
 * The comparison saw ids only, so a correction that landed on one copy and not the other was
 * invisible until the last check before the commit - which is why a row could be provably absent
 * at one step and present at the final one. It compares descriptions now, against the text the
 * corrections document says each id should hold. */
test('the copy comparison names a row whose description is not the one the corrections document says', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-drift-'));
  const dir = path.join(root, 'database', 'registry');
  fs.mkdirSync(dir, { recursive: true });
  const copy = path.join(dir, 'courses-catalog.json');
  fs.writeFileSync(copy, JSON.stringify([
    { id: 'course-a', description: '' },
    { id: 'course-b', description: 'the text a page published' },
  ]));
  const shipped = [
    { id: 'course-a', description: '' },
    { id: 'course-b', description: 'a placeholder the corrections document blanked' },
  ];
  const descriptions = new Map([['course-b', '']]);

  const problems = copyDisagreements(shipped, { root, descriptions });
  assert.strictEqual(problems.length, 1);
  /* the record carries the three texts, not only the id: a red run that names an id leaves a reader
     to guess which side is wrong, which is the fault the floor message was fixed for the same day */
  assert.deepStrictEqual(problems[0].drifted.map((entry) => entry.id), ['course-b'], 'the id whose text disagrees is named');
  assert.strictEqual(problems[0].drifted[0].corrections, '', 'what the corrections document says is in the record');
  assert.strictEqual(problems[0].drifted[0].database, 'a placeholder the corrections document blanked');
  assert.strictEqual(problems[0].drifted[0].copy, 'the text a page published');
  assert.match(describeDisagreements(problems)[0], /course-b/);

  /* once the copy on disk holds the text the corrections document decided, the same write agrees */
  fs.writeFileSync(copy, JSON.stringify([
    { id: 'course-a', description: '' },
    { id: 'course-b', description: '' },
  ]));
  const agreeing = copyDisagreements([{ id: 'course-a', description: '' }, { id: 'course-b', description: '' }], { root, descriptions });
  assert.deepStrictEqual(agreeing.flatMap((p) => p.drifted || []), [], 'the same text on both sides is agreement');
});
