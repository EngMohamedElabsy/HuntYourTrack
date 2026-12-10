'use strict';
/*
 * The guard compares the fetch's tree with the database's projection. descriptions/ and
 * country-courses.json are written by the export and never by the fetch, so comparing them with
 * the copied tree compared today's export with yesterday's commit: 36 description shards, one row
 * each, and country-courses.json in both directions, on a night when nothing was wrong.
 *
 * This proves the two halves of the fix on real trees: those files stop being compared, and a file
 * the fetch does write still fails the run when a row is missing. It runs the script as the
 * workflow runs it, on temporary directories, with no database involved.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', 'scripts', 'ci', 'data-diff.js');

function tree(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'data-diff-'));
  for (const [name, body] of Object.entries(files)) {
    const target = path.join(dir, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, typeof body === 'string' ? body : JSON.stringify(body, null, 2));
  }
  return dir;
}

const run = (fetched, shipped) => spawnSync(process.execPath, [SCRIPT, '--fetched', fetched, '--shipped', shipped, '--identities'], { encoding: 'utf-8' });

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
  assert.match(result.stdout, /not compared: 2 file\(s\) under descriptions\/ and country-courses\.json/);
  // the count is the point: the comparison did not get smaller without saying so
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
