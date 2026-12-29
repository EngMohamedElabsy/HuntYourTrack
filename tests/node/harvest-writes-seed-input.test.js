'use strict';
/*
 * The catalogue harvest, the seed, the reconciler and the export have to agree on one file each.
 *
 *   harvest     (backend/sync/live.js)      -> database/registry/courses-catalog.json  (full text)
 *   reconciler  (backend/sync/datasets.js)  -> reads that same registry copy
 *   seed        (backend/seed/seed.js)      -> reads that same registry copy
 *   export      (backend/lib/dataset-files) -> builds the shipped copy from MySQL
 *
 * The harvest used to append to the shipped copy while the seed read the registry copy, so
 * seed's pruneMissing deleted every scraped course on the next start, the reconciler never saw
 * the new rows, and the next export rebuilt the shipped file without them: a scrape survived
 * nothing but the process that made it. These tests hold the four ends together.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('the harvest writes the registry copy, not the shipped one', () => {
  const live = read('backend/sync/live.js');
  assert.ok(live.includes("path.join(env.registryDir, 'courses-catalog.json')"), 'harvest writes the registry copy');
  assert.ok(!live.includes("path.join(env.dataDir, 'courses-catalog.json')"), 'harvest does not write the shipped copy');
});

test('the reconciler diffs MySQL against that same copy', () => {
  const ds = read('backend/sync/datasets.js');
  assert.ok(ds.includes("readHarvested('courses-catalog.json')"), 'courses are read from the registry copy');
  assert.ok(!ds.includes("const courses = readJson('courses-catalog.json')"), 'courses are not read from the shipped copy');
});

test('the seed reads that same copy', () => {
  assert.ok(read('backend/seed/seed.js').includes("inputs.readRegistry('courses-catalog.json')"), 'seed reads the registry copy');
});

test('the export builds the shipped copy from the database', () => {
  const files = read('backend/lib/dataset-files.js');
  const from = files.indexOf('buildCourses');
  assert.ok(from > -1, 'buildCourses exists');
  assert.ok(/FROM courses|queryAll/.test(files.slice(from)), 'buildCourses reads the courses table');
});
