#!/usr/bin/env node
/*
 * Fails the build when the data the site ships disagrees with the numbers the site prints.
 *
 * counts.json is what the home card and the pager totals quote. The catalogue, the opportunities
 * and the provider list are what the pages actually read. On Dec 8 the nightly ingestion replaced
 * the committed catalogue with the 1,976 courses it managed to fetch that night, while counts.json
 * still said 8,805, so the site shipped a quarter of its own catalogue and printed both numbers on
 * the same page. Nothing compared the two, so it shipped silently. This compares them, and it runs
 * before every deploy and before the nightly sync is allowed to commit.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(root, rel), 'utf-8'));
}

function lengthOf(value) {
  if (Array.isArray(value)) return value.length;
  if (value && typeof value === 'object') {
    for (const key of ['records', 'items', 'data']) {
      if (Array.isArray(value[key])) return value[key].length;
    }
  }
  return 0;
}

const counts = readJson('frontend/data/counts.json');
const checks = [
  ['courses', counts.courses, 'frontend/data/courses-catalog.json'],
  ['internships', counts.internships, 'frontend/data/opportunities.json'],
  ['providers', counts.providers, 'frontend/data/providers.json'],
];

let failures = 0;
for (const [name, expected, file] of checks) {
  const actual = lengthOf(readJson(file));
  if (expected !== actual) {
    failures += 1;
    console.error(`MISMATCH ${name}: counts.json says ${expected}, ${file} holds ${actual}`);
  } else {
    console.log(`ok ${name}: ${actual}`);
  }
}

if (failures > 0) {
  console.error('');
  console.error(`${failures} data file(s) disagree with counts.json. The site would print one number and`);
  console.error('serve another. Fix the data (or the count) before this build ships.');
  process.exit(1);
}

console.log('data counts agree with counts.json');
