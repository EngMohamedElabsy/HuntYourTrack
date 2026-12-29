'use strict';
/*
 * The guard compares the fetch's tree with the database's projection, and it can only compare the
 * files the fetch writes: descriptions/, country-courses.json and providers.json are written by the
 * export and never by the fetch, so comparing them with the copied tree compared today's export with
 * yesterday's commit, one row per shard and one key per country, on a night when nothing was wrong.
 *
 * The workflow names the files the fetch does write with --only, and this proves both halves on real
 * trees: those files stop being compared and the summary says how many were left out, and a file the
 * fetch does write still fails the run when a row is missing. It runs the script as the workflow runs
 * it, on temporary directories, with no database involved.
 *
 * A skip list of the export's own files was tried first and had to be extended every time the export
 * gained a file; naming the files that have a fetch side cannot fall behind that way.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', '..', 'scripts', 'ci', 'data-diff.js');

function tree(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'data-diff-'));
  for (const [name, body] of Object.entries(files)) {
    const target = path.join(dir, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, typeof body === 'string' ? body : JSON.stringify(body, null, 2));
  }
  return dir;
}

/* the four files the fetch writes, which is what .github/workflows/daily-catalog-sync.yml passes */
const FETCH_WRITTEN = 'courses-catalog.json,opportunities.json,jobs-live.json,job-descriptions/';
const run = (fetched, shipped) => spawnSync(process.execPath, [SCRIPT, '--fetched', fetched, '--shipped', shipped, '--identities', '--only', FETCH_WRITTEN], { encoding: 'utf-8' });

const catalogue = [{ id: 'course-a', enrollmentUrl: 'https://example.invalid/a' }, { id: 'course-b', enrollmentUrl: 'https://example.invalid/b' }];

test('a shard and the country file that only the export writes are not the fetch\'s to agree with', () => {
  const fetched = tree({
    'courses-catalog.json': catalogue,
    'descriptions/03.json': { 'course-a': 'fetched text' },
    'country-courses.json': { Turkey: 3 },
  });
  const shipped = tree({
    'courses-catalog.json': catalogue,
    'descriptions/03.json': { 'course-a': 'exported text', 'coursera-x': 'exported text' },
    'country-courses.json': { 'United States': 4845 },
  });
  const result = run(fetched, shipped);
  assert.strictEqual(result.status, 0, result.stderr);
  // the count is the point: the comparison did not get smaller without saying so
  assert.match(result.stdout, /not compared: 2 file\(s\) the fetch does not write/);
  assert.match(result.stdout, /fetch and database agree on 1 file\(s\)/);
});

test('a row the fetch wrote and the database did not still stops the run', () => {
  const fetched = tree({
    'courses-catalog.json': [...catalogue, { id: 'course-c', enrollmentUrl: 'https://example.invalid/c' }],
    'descriptions/03.json': { 'course-a': 'fetched text' },
  });
  const shipped = tree({
    'courses-catalog.json': catalogue,
    'descriptions/03.json': { 'course-a': 'exported text' },
  });
  const result = run(fetched, shipped);
  assert.strictEqual(result.status, 1);
  assert.match(result.stderr, /DRIFT courses-catalog\.json: 1 row\(s\) the fetch wrote and the database did not/);
});


/* ONE REMOVAL, ONE EXCUSE. A merge entry in course-corrections.json says "the same course as X: both
   rows enrol to <url>", so the url it names is the url the surviving row still carries. As a set of
   names, that url excused every row carrying it: 40 live rows sat outside the loss guard behind a
   sibling's merge entry on 26 December 2026. The excuse is counted now, so one entry covers one row. */
const merged = (id, url) => ({ id, enrollmentUrl: url, reason: 'the same course as course-a: both rows enrol to ' + url });
const corrections = (root, removed) => {
    const file = path.join(root, 'corrections.json');
    fs.writeFileSync(file, JSON.stringify({ removed }, null, 2));
    return file;
};
const withExcuses = (fetched, shipped, file) => spawnSync(process.execPath,
    [SCRIPT, '--fetched', fetched, '--shipped', shipped, '--identities', '--only', 'courses-catalog.json', '--allow-removed', file],
    { encoding: 'utf-8' });

test('a merge entry excuses the row that went, and not the sibling that carries the same url', () => {
    const url = 'https://example.invalid/same';
    /* the fetch writes both rows (the harvest knows nothing about the corrections); the export drops
       the merged-away one, so one row with that url is missing and one excuse covers it */
    const fetched = tree({ 'courses-catalog.json': [{ id: 'course-a', enrollmentUrl: url }, { id: 'course-gone', enrollmentUrl: url }] });
    const shipped = tree({ 'courses-catalog.json': [{ id: 'course-a', enrollmentUrl: url }] });
    const ok = withExcuses(fetched, shipped, corrections(fetched, [merged('course-gone', url)]));
    assert.strictEqual(ok.status, 0, `one missing row, one excuse: ${ok.stdout}${ok.stderr}`);

    /* now the sibling is lost from the shipped side as well: two rows missing, one excuse, so the
       second is a real loss and the guard has to see it */
    const empty = tree({ 'courses-catalog.json': [] });
    const lost = withExcuses(fetched, empty, corrections(fetched, [merged('course-gone', url)]));
    assert.strictEqual(lost.status, 1, 'one excuse cannot cover two rows');
    assert.match(lost.stderr, /1 row\(s\) the fetch wrote and the database did not/);
});

test('two merges that name the same url each excuse their own row', () => {
    const url = 'https://example.invalid/same';
    const fetched = tree({ 'courses-catalog.json': [
        { id: 'course-a', enrollmentUrl: url },
        { id: 'course-gone-1', enrollmentUrl: url },
        { id: 'course-gone-2', enrollmentUrl: url },
    ] });
    const shipped = tree({ 'courses-catalog.json': [{ id: 'course-a', enrollmentUrl: url }] });
    const run = withExcuses(fetched, shipped, corrections(fetched, [merged('course-gone-1', url), merged('course-gone-2', url)]));
    assert.strictEqual(run.status, 0, `two entries, two rows: ${run.stdout}${run.stderr}`);
});
