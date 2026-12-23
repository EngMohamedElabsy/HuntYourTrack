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

test('the courses index counts the catalogue it summarises', () => {
  const index = read('database/registry/courses/index.json');
  const catalogue = read('frontend/data/courses-catalog.json');
  assert.strictEqual(index.totalCourses, catalogue.length,
    `database/registry/courses/index.json says ${index.totalCourses} courses; the catalogue holds ${catalogue.length}`);
});

test('the internships index counts the postings it summarises', () => {
  const index = read('database/registry/internships/index.json');
  const postings = read('frontend/data/opportunities.json');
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
