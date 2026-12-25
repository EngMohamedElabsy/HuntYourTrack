'use strict';
/*
 * The declaration a floor reads is every way a row is allowed to leave, and each half is the test its
 * own sentence describes.
 *
 * On 25 December the export went green for the first time in ten days and the guard after it refused
 * the run twice, on two lines that were both false of the data:
 *
 *   "1944 id(s) are declared folded and are still in the catalogue" - 0 of the 1,944 were in the
 *   catalogue. The test was declared minus vanished, and a row folded on an earlier night is in
 *   neither HEAD nor tonight's catalogue, so it can never be in vanished. The sentence says "still in
 *   the catalogue"; the test is membership in the catalogue, and that is what it asks now.
 *
 *   "4 row(s) left the catalogue and nothing declared them" - all four were declared. The link check
 *   recorded their pages as 404, the pipeline took them out, and the writer recorded each one in
 *   database/registry/removed-rows-dropped.json with its url, its status and the day. The guard read
 *   only the fold declaration, so a prune it had asked for read as an accident.
 *
 * The third case here is the one that matters most: a row that left with nothing naming it still
 * fails. A guard that stops being able to tell "declared" from "vanished" from "never looked" is not
 * a guard, and the repair for a false alarm must not become an exemption.
 *
 * The tree is symlinks into this checkout with the catalogue and the two records replaced, the same
 * way tests/data-floor.test.js builds one, so the numbers are today's and the arithmetic is the
 * guard's own.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'ci', 'data-floor.js');
const REAL_DATA = path.join(ROOT, 'frontend', 'data');
const REAL_FLOOR = path.join(ROOT, 'database', 'registry', 'data-floor.json');

const FILES = ['courses-catalog.json', 'providers.json', 'opportunities.json', 'courses-arabic.json', 'country-courses.json', 'jobs-live.json'];

/** a data tree of symlinks, a floor the test owns, and a registry root for the prune record */
function tree() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-fold-'));
  const data = path.join(dir, 'data');
  fs.mkdirSync(path.join(data, 'descriptions'), { recursive: true });
  fs.mkdirSync(path.join(data, 'job-descriptions'), { recursive: true });
  for (const name of FILES) fs.symlinkSync(path.join(REAL_DATA, name), path.join(data, name));
  for (const name of fs.readdirSync(path.join(REAL_DATA, 'descriptions'))) {
    if (name.endsWith('.json')) fs.symlinkSync(path.join(REAL_DATA, 'descriptions', name), path.join(data, 'descriptions', name));
  }
  for (const name of fs.readdirSync(path.join(REAL_DATA, 'job-descriptions'))) {
    if (name.endsWith('.json')) fs.symlinkSync(path.join(REAL_DATA, 'job-descriptions', name), path.join(data, 'job-descriptions', name));
  }
  const floor = path.join(dir, 'data-floor.json');
  fs.copyFileSync(REAL_FLOOR, floor);
  const registry = path.join(dir, 'registry-root');
  fs.mkdirSync(path.join(registry, 'database', 'registry'), { recursive: true });
  /* WHAT WAS THERE BEFORE, which this test owns rather than git HEAD: inside a run the tree holds the
     night's build and HEAD holds the last commit, so HEAD would name rows that left in the ordinary
     course of a night - the four Pearson 404s among them - and the guard would be right to call them
     undeclared. A test asks about the drop it made, so it says what the catalogue was before it. */
  const head = path.join(dir, 'before-catalogue.json');
  fs.copyFileSync(path.join(REAL_DATA, 'courses-catalog.json'), head);
  return { dir, data, floor, registry, head };
}

function run(args, t) {
  return spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: ROOT,
    encoding: 'utf-8',
    env: { ...process.env, DATA_DIR: t.data, DATA_FLOOR_FILE: t.floor, DATA_REGISTRY_ROOT: t.registry, DATA_HEAD_FILE: t.head },
  });
}

/** the catalogue with the last `count` rows taken out, which is what a run's drops look like */
function dropRows(data, count) {
  const rows = JSON.parse(fs.readFileSync(path.join(REAL_DATA, 'courses-catalog.json'), 'utf-8'));
  const gone = rows.slice(rows.length - count);
  const kept = rows.slice(0, rows.length - count);
  const target = path.join(data, 'courses-catalog.json');
  fs.unlinkSync(target);
  fs.writeFileSync(target, JSON.stringify(kept));
  return { gone, kept: kept.length };
}

/** the prune record the pipeline writes when the link check takes a row out */
function recordPrune(t, rows) {
  const file = path.join(t.registry, 'database', 'registry', 'removed-rows-dropped.json');
  fs.writeFileSync(file, JSON.stringify({
    reason: 'every id a catalogue writer took out, with the day it went and the reason',
    rows: rows.map((row) => ({
      id: row.id,
      dropped: '2026-12-25',
      reason: 'the course link check recorded the URL as 404',
      url: row.enrollmentUrl || row.url || '',
      status: 404,
    })),
  }));
  return file;
}

/** a fold declaration naming ids, wherever they came from */
function declareFolded(t, ids) {
  const file = path.join(t.dir, 'catalogue-duplicates-folded.json');
  fs.writeFileSync(file, JSON.stringify({ folded: '2026-12-25', rows: ids.map((id) => ({ id })) }));
  return file;
}

/* The shape of 25 December: 1,944 ids folded on earlier nights and in neither HEAD nor tonight's
   catalogue, and four rows the link check took out and the writer recorded. Both must pass, and the
   line must say which record each number came from. */
test('a fold from an earlier night and a recorded prune are both declarations, not losses', () => {
  const t = tree();
  const dropped = dropRows(t.data, 4);
  recordPrune(t, dropped.gone);
  // ids that are in neither HEAD nor tonight's catalogue, the way every earlier night's fold is
  const foldedLongAgo = ['course-folded-on-an-earlier-night-1', 'course-folded-on-an-earlier-night-2', 'course-folded-on-an-earlier-night-3'];
  const declared = declareFolded(t, foldedLongAgo);

  const out = run(['--no-loss', '--dedupe-file', declared], t);
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /ok dedupe: 3 folded id\(s\) declared and none of them is in the catalogue, 4 recorded prune\(s\)/);
  assert.match(out.stdout, /every one was named/);
  assert.match(out.stdout, /removed-rows-dropped\.json/, 'the line names the record the prune count came from');
});

/* The repair must not become an exemption: a row that left and nothing names still stops the run. */
test('a row that left with nothing naming it still fails, and the line names the row', () => {
  const t = tree();
  const dropped = dropRows(t.data, 4);
  recordPrune(t, dropped.gone.slice(0, 3));
  const declared = declareFolded(t, ['course-folded-on-an-earlier-night-1']);
  const unnamed = dropped.gone[3].id;

  const out = run(['--no-loss', '--dedupe-file', declared], t);
  assert.equal(out.status, 1, 'a row nothing names is an accident');
  assert.match(out.stderr, /1 row\(s\) left the catalogue and nothing declared them/);
  assert.ok(out.stderr.includes(unnamed), `the refusal names the row that left: ${unnamed}`);
  assert.match(out.stderr, /The repository was not committed/);
});

/* And the half whose sentence was wrong: a folded id that IS in the catalogue is a permission slip. */
test('a folded id that is still in the catalogue fails, because the test is membership', () => {
  const t = tree();
  const rows = JSON.parse(fs.readFileSync(path.join(REAL_DATA, 'courses-catalog.json'), 'utf-8'));
  const stillHere = rows.slice(0, 3).map((row) => row.id);
  const declared = declareFolded(t, stillHere);

  const out = run(['--no-loss', '--dedupe-file', declared], t);
  assert.equal(out.status, 1);
  assert.match(out.stderr, /3 id\(s\) are declared folded and are still in the catalogue/);
  assert.ok(out.stderr.includes(stillHere[0]), 'the refusal names the first id still in the catalogue');
});

/* The same two shapes through the floor sync, so the two readers cannot drift apart again. */
test('the floor sync reads the same two records the check reads', () => {
  const t = tree();
  const dropped = dropRows(t.data, 4);
  recordPrune(t, dropped.gone);
  const declared = declareFolded(t, ['course-folded-on-an-earlier-night-1']);
  const mergedFile = path.join(t.dir, 'merged.json');
  fs.writeFileSync(mergedFile, JSON.stringify({ removed: 0 }));

  const out = run(['--sync', '--merged-file', mergedFile, '--dedupe-file', declared], t);
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /floor sync: 1 folded id\(s\) declared and none of them is in the catalogue, 4 recorded prune\(s\)/);
  const after = JSON.parse(fs.readFileSync(t.floor, 'utf-8')).counts.courses.floor;
  assert.equal(after, dropped.kept, 'the floor follows the rows that are left');
});
