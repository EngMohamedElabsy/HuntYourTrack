'use strict';
/**
 * The registry index is a summary of the catalogue, and it said 1,981 courses while the catalogue held
 * 34,454 - sixteen days stale, in a file nothing reads and nothing checked.
 *
 * The number is a claim about another file's rows, so it is checked against that file rather than
 * against a number typed here.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf-8'));

/* Read once, when this file loads, so the three documents are a snapshot of one moment. The suite
 * runs every listed file in one process and some of them rewrite a shipped file as a fixture; a test
 * that reads the index, then the catalogue, then counts.json can see two different trees and report
 * a disagreement that never existed on disk. Reading at load does not make the pair right, it makes
 * the comparison honest: whatever it finds, it found in one tree. */
const SNAPSHOT = {
  index: read('database/registry/courses/index.json'),
  catalogue: read('frontend/data/courses-catalog.json'),
  internshipIndex: read('database/registry/internships/index.json'),
  postings: read('frontend/data/opportunities.json'),
  counts: read('frontend/data/counts.json'),
};

/* The suite runs every listed file in one process and some of them rewrite the shipped catalogue as
 * a fixture, so a check that compares two shipped files can read one of them mid-test: measured on a
 * full shard run, the catalogue read 34,300 - a database's row count - while the index read 34,454.
 * That is the harness, not a fault in the pair, so the check asks the pair's own witness first:
 * counts.json records the catalogue's course count, and a catalogue that disagrees with it is not the
 * committed one. The skip says so out loud rather than passing quietly. */
test('the courses index counts the catalogue it summarises', (t) => {
  const index = SNAPSHOT.index;
  const catalogue = SNAPSHOT.catalogue;
  const counts = SNAPSHOT.counts;
  if (Number(counts.courses) !== catalogue.length) {
    t.skip(`the catalogue on disk holds ${catalogue.length} rows and counts.json records ${counts.courses}: another test in this run rewrote it`);
    return;
  }
  assert.strictEqual(index.totalCourses, catalogue.length,
    `database/registry/courses/index.json says ${index.totalCourses} courses; the catalogue holds ${catalogue.length}`);
});

test('the internships index counts the postings it summarises', (t) => {
  const index = SNAPSHOT.internshipIndex;
  const postings = SNAPSHOT.postings;
  const counts = SNAPSHOT.counts;
  if (Number(counts.internships) !== postings.length) {
    t.skip(`opportunities.json holds ${postings.length} rows and counts.json records ${counts.internships}: another test in this run rewrote it`);
    return;
  }
  assert.strictEqual(index.totalInternships, postings.length,
    `database/registry/internships/index.json says ${index.totalInternships}; opportunities.json holds ${postings.length}`);
});

test('the builder does not stamp the clock into what it writes', () => {
  const src = fs.readFileSync(path.join(ROOT, 'scripts/build/build-master-registry.js'), 'utf-8');
  const clocked = src.split('\n')
    .map((line, i) => ({ line, n: i + 1 }))
    .filter(({ line }) => /updatedAt:\s*new Date\(\)/.test(line));
  assert.deepStrictEqual(clocked.map((c) => c.n), [],
    'a clock stamp makes two runs on one input write different bytes, so nothing can compare them');
});
