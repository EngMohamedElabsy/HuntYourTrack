'use strict';
/**
 * The built tree is an instrument, and an instrument that is missing a file reports nothing while
 * looking green.
 *
 * Three times on 24 December a check failed against a captured tree because the capture list did not
 * carry a file the check reads: courses-arabic.json (the arabic check compared main's file with the
 * run's counts.json), skill-courses.json (the skills check compared the run's catalogue with main's
 * map), and before that a whole spec file missing from the shard map. Each one cost a reading and
 * each one was the instrument's fault, not the data's.
 *
 * So the list is held to what the suite actually reads: every frontend/data file a test names by
 * path has to be in the capture, or the next reader gets a comparison that never existed on disk.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = require('../paths').ROOT;

/** the files the built-tree artifact uploads, from the workflow that uploads them */
function capturedFiles() {
  const yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'daily-catalog-sync.yml'), 'utf-8');
  const at = yml.indexOf('name: built-tree');
  assert.ok(at !== -1, 'the workflow no longer uploads a built-tree artifact');
  const block = yml.slice(at, yml.indexOf('retention-days', at));
  const paths = [...block.matchAll(/^\s+([\w./-]+\.json)\s*$/gm)].map((m) => m[1]);
  const dirs = [...block.matchAll(/^\s+([\w./-]+\/)\s*$/gm)].map((m) => m[1]);
  return { paths, dirs };
}

test('the capture is the whole of frontend/data, so no check can be missing a file', () => {
  const { dirs } = capturedFiles();
  assert.ok(dirs.includes('frontend/data/'), 'frontend/data/ is captured as a directory; a per-file list is what left three checks comparing two different trees in one day');
});

test('every frontend/data file the suite reads by path is in the built-tree capture', () => {
  const { paths, dirs } = capturedFiles();
  const read = new Set(paths.map((p) => p.replace(/^frontend\/data\//, '')));
  const tests = ['node', 'db'].flatMap((dir) => fs.readdirSync(path.join(ROOT, 'tests', dir))
    .filter((name) => name.endsWith('.test.js'))
    .map((name) => fs.readFileSync(path.join(ROOT, 'tests', dir, name), 'utf-8')))
    .join('\n');
  const named = new Set([...tests.matchAll(/frontend\/data\/([\w.-]+\.json)/g)].map((m) => m[1]));
  assert.ok(named.size > 10, `the scan found only ${named.size} files, so it is not reading the suite`);
  const missing = [...named].filter((name) => !read.has(name) && !dirs.includes('frontend/data/'));
  if (dirs.includes('frontend/data/')) return; // the whole tree is captured; nothing can be missing
  assert.deepStrictEqual(missing, [], `the built tree does not carry ${missing.join(', ')}, and a check that reads one of them compares two different trees`);
});

test('the capture carries the whole registry, which is where the records live', () => {
  const { dirs } = capturedFiles();
  assert.ok(dirs.includes('database/registry/'), 'database/registry/ is captured as a directory, so a new record file is carried without editing the list');
});
